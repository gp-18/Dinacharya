"""Where Money shows up besides its own page: calendar, Needs attention, Coming up,
reminders, quick add, the Telegram bot, Progress and the cron (SPEC 4)."""

from datetime import date, datetime, time, timedelta
from decimal import Decimal
from uuid import UUID, uuid5

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

import app.money.limits  # noqa: F401  (the limit alerts)
from app.calendar.schemas import CalendarItem
from app.calendar.sources import calendar_source
from app.cron.jobs import daily_job
from app.money import maths
from app.money.bills import BillService
from app.money.entries import EntryService
from app.money.models import AccountRow, BillRow, TransactionRow
from app.money.schemas import BillCreate, EntryCreate
from app.money.summary import budget_for, by_category, month_totals, spent
from app.profiles.models import ProfileRow
from app.progress.maths import percent
from app.progress.registry import Window, area_source
from app.progress.schemas import AreaRow
from app.quick_add.savers import SaveContext, saver
from app.quick_add.schemas import QuickAddPreview
from app.reminders.registry import Due, Tick, reminder_source
from app.search.registry import PER_KIND, Query, SearchHit, search_source
from app.telegram.commands import BotContext, command, handle_text
from app.today.attention import attention_source
from app.today.coming import coming_source
from app.today.schemas import AttentionItem, ComingItem

BILL_REMIND_AT = time(9, 0)
MONTH_SUMMARY_AT = time(20, 0)  # on the month's last day
ATTENTION_DAYS = 3


def _rupees(value: Decimal) -> str:
    return f"₹{value:,.0f}" if value == value.to_integral() else f"₹{value:,.2f}"


@calendar_source
async def calendar(
    session: AsyncSession, user_id: UUID, start: date, end: date
) -> list[CalendarItem]:
    """Unpaid bills; a paid one leaves the calendar."""
    dues = await BillService(session, user_id).dues(start, end, today=start, with_overdue=False)
    return [
        CalendarItem(
            kind="bill",
            ref_id=d.bill_id,
            title=f"{d.title} {_rupees(d.amount)}",
            date=d.due_date,
            href="/money",
        )
        for d in dues
    ]


@attention_source
async def bills_due(session: AsyncSession, user_id: UUID, today: date) -> list[AttentionItem]:
    dues = await BillService(session, user_id).dues(
        today, today + timedelta(days=ATTENTION_DAYS), today
    )
    out = []
    for d in dues:
        days = (d.due_date - today).days
        meta = (
            f"Overdue by {-days} day{'s' if days < -1 else ''}"
            if days < 0
            else "Due today"
            if days == 0
            else f"Due in {days} day{'s' if days > 1 else ''}"
        )
        out.append(
            AttentionItem(
                title=f"{d.title} {_rupees(d.amount)}",
                meta=meta,
                area="Money",
                href="/money",
                tone="coral" if days < 0 else "amber",
            )
        )
    return out


@coming_source
async def coming(
    session: AsyncSession, user_id: UUID, today: date, until: date
) -> list[ComingItem]:
    dues = await BillService(session, user_id).dues(
        today + timedelta(days=ATTENTION_DAYS + 1), until, today, with_overdue=False
    )
    return [
        ComingItem(
            title=d.title,
            date=d.due_date,
            meta=f"Bill · {_rupees(d.amount)}",
            kind="bill",
            href="/money",
        )
        for d in dues
    ]


@reminder_source
async def bill_reminders(tick: Tick) -> list[Due]:
    tz = tick.tz
    start = tick.lo.astimezone(tz).date()
    service = BillService(tick.session, tick.user_id)
    dues = await service.dues(start, start + timedelta(days=31), start, with_overdue=False)
    offsets = (
        {
            b.id: b.remind_offsets
            for b in await service.rows.all(BillRow.id.in_({d.bill_id for d in dues}))
        }
        if dues
        else {}
    )
    out = []
    for d in dues:
        at = datetime.combine(d.due_date, BILL_REMIND_AT, tz)
        for offset in offsets.get(d.bill_id, []):
            out.append(
                Due(
                    source="bill",
                    source_id=d.bill_id,
                    occurrence=at,
                    offset=offset,
                    title=f"{d.title} {_rupees(d.amount)}",
                    body="Due today" if offset == 0 else f"Due {d.due_date:%a %d %b}",
                    url="/money",
                )
            )
    return out


async def month_text(session: AsyncSession, user_id: UUID, month: date) -> str | None:
    """The month in money in three short lines; None when nothing was logged."""
    start, end = maths.month_start(month), maths.month_end(month)
    totals = await month_totals(session, user_id, start, end)
    if not totals:
        return None
    spent_now = totals.get("expense", Decimal(0))
    income = totals.get("income", Decimal(0))
    prev = maths.add_months(start, -1)
    spent_before = await spent(session, user_id, prev, maths.month_end(prev))
    line = f"Spent {_rupees(spent_now)}"
    if spent_before:
        change = round((spent_now - spent_before) * 100 / spent_before)
        word = "more" if change > 0 else "less"
        line += f", {abs(change)}% {word} than {prev:%B}" if change else f", same as {prev:%B}"
    lines = [line]
    if income:
        saved = maths.saved_percent(income, spent_now)
        lines.append(
            f"Earned {_rupees(income)}"
            + (f" · saved {saved}%" if saved is not None and saved > 0 else "")
        )
    categories = await by_category(session, user_id, start, end)
    top = [c for c in categories if c.spent][:3]
    if top:
        lines.append("Top: " + " · ".join(f"{c.name} {_rupees(c.spent)}" for c in top))
    over = [c.name for c in categories if c.limit and c.spent > c.limit]
    if over:
        lines.append("Over the limit: " + ", ".join(over))
    return "\n".join(lines)


@reminder_source
async def month_summary(tick: Tick) -> list[Due]:
    """8 pm on the last day of the month: where the money went."""
    tz = tick.tz
    day = tick.hi.astimezone(tz).date()
    if day != maths.month_end(day):
        return []
    at = datetime.combine(day, MONTH_SUMMARY_AT, tz)
    if not tick.lo < at <= tick.hi:
        return []
    body = await month_text(tick.session, tick.user_id, day)
    if body is None:
        return []
    return [
        Due(
            source="month",
            source_id=uuid5(tick.user_id, f"money:{day:%Y-%m}"),
            occurrence=at,
            offset=0,
            title=f"{day:%B} in money",
            body=body,
            url="/money?view=reports",
            snoozable=False,
        )
    ]


async def _account_for(session: AsyncSession, user_id: UUID, method: str | None) -> UUID | None:
    accounts = (
        await session.scalars(
            select(AccountRow)
            .where(AccountRow.user_id == user_id, AccountRow.archived.is_(False))
            .order_by(AccountRow.sort_order, AccountRow.created_at)
        )
    ).all()
    if not accounts:
        return None
    if method == "cash":
        cash = next((a for a in accounts if a.kind == "cash" or a.name.lower() == "cash"), None)
        if cash:
            return cash.id
    elif method:
        named = next((a for a in accounts if method in a.name.lower()), None)
        if named:
            return named.id
    bank = (
        next((a for a in accounts if a.kind != "cash"), accounts[0])
        if method in ("upi", "card")
        else accounts[0]
    )
    return bank.id


@saver("expense")
async def save_expense(ctx: SaveContext, p: QuickAddPreview) -> UUID | None:
    """ "Spent 340 on lunch upi": an expense from the matching account, categorised by rules."""
    if p.amount is None or p.amount <= 0:
        return None
    account_id = await _account_for(ctx.session, ctx.user_id, p.method)
    if account_id is None:
        return None  # no accounts yet: the Inbox keeps it
    entry = await EntryService(ctx.session, ctx.user_id).create(
        EntryCreate(
            kind="expense",
            amount=p.amount,
            account_id=account_id,
            merchant=p.title[:120],
            date=ctx.today,
        )
    )
    return entry.id


@saver("bill")
async def save_bill(ctx: SaveContext, p: QuickAddPreview) -> UUID | None:
    """ "Pay internet on 5th every month 999": a monthly bill."""
    if p.amount is None or p.amount <= 0:
        return None
    bill = await BillService(ctx.session, ctx.user_id).create(
        BillCreate(
            title=p.title[:120],
            amount=p.amount,
            account_id=await _account_for(ctx.session, ctx.user_id, None),
            start_date=p.date or ctx.today,
            rrule=p.rrule or "FREQ=MONTHLY",
        ),
        ctx.today,
    )
    return bill.id


@command("spent", "/spent 340 lunch adds an expense")
async def spent_command(ctx: BotContext, args: str) -> str:
    if not args:
        return "Send /spent with the amount and what it was for, e.g. /spent 340 lunch"
    return await handle_text(ctx, f"spent {args}")


@area_source
async def spending(w: Window) -> list[AreaRow]:
    """Spending vs the budget for the window (a lower number is better)."""
    budget = await budget_for(w.session, w.user_id, w.start)
    used = await spent(w.session, w.user_id, w.start, min(w.end, w.today))
    if not budget and not used:
        return []
    planned = maths.prorated(budget, w.start, w.end) if budget else Decimal(0)
    return [
        AreaRow(
            key="spending",
            label="Spending",
            unit="₹",
            done=used,
            planned=planned,
            percent=percent(used, planned) if planned else None,
            lower_is_better=True,
        )
    ]


@daily_job
async def autopay(session: AsyncSession, profile: ProfileRow, today: date) -> None:
    await BillService(session, profile.user_id).autopay(today)


@search_source
async def entries(q: Query) -> list[SearchHit]:
    rows = await q.session.execute(
        select(
            TransactionRow.id,
            TransactionRow.merchant,
            TransactionRow.note,
            TransactionRow.amount,
            TransactionRow.date,
        )
        .where(
            TransactionRow.user_id == q.user_id,
            or_(
                TransactionRow.merchant.ilike(q.like, escape="\\"),
                TransactionRow.note.ilike(q.like, escape="\\"),
            ),
        )
        .order_by(TransactionRow.date.desc())
        .limit(PER_KIND)
    )
    return [
        SearchHit(
            kind="entry",
            id=i,
            title=f"{m or n} · {_rupees(a)}",
            date=d,
            snippet=n if m and n else None,
        )
        for i, m, n, a, d in rows
    ]
