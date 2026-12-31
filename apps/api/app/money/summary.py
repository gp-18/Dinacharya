"""Month summary and reports (SPEC 3.10)."""

from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.money import maths
from app.money.ledger import Ledger
from app.money.models import BudgetRow, CategoryRow, TransactionRow
from app.money.schemas import (
    CategorySpend,
    DaySpend,
    MerchantSpend,
    MonthSummary,
    MonthTotals,
    Report,
)


async def budget_for(session: AsyncSession, user_id: UUID, month: date) -> Decimal | None:
    """The latest budget set for this month or before; 0 means it was removed."""
    amount = await session.scalar(
        select(BudgetRow.amount)
        .where(BudgetRow.user_id == user_id, BudgetRow.month <= maths.month_start(month))
        .order_by(BudgetRow.month.desc())
        .limit(1)
    )
    return amount if amount else None


async def set_budget(
    session: AsyncSession, user_id: UUID, month: date, amount: Decimal | None
) -> None:
    stmt = insert(BudgetRow).values(
        user_id=user_id, month=maths.month_start(month), amount=amount or Decimal(0)
    )
    await session.execute(
        stmt.on_conflict_do_update(constraint="budget_month", set_={"amount": stmt.excluded.amount})
    )


async def spent(session: AsyncSession, user_id: UUID, start: date, end: date) -> Decimal:
    total = await session.scalar(
        select(func.sum(TransactionRow.amount)).where(
            TransactionRow.user_id == user_id,
            TransactionRow.kind == "expense",
            TransactionRow.date.between(start, end),
        )
    )
    return Decimal(total or 0)


async def month_totals(
    session: AsyncSession, user_id: UUID, start: date, end: date
) -> dict[str, Decimal]:
    rows = await session.execute(
        select(TransactionRow.kind, func.sum(TransactionRow.amount))
        .where(
            TransactionRow.user_id == user_id,
            TransactionRow.kind != "transfer",
            TransactionRow.date.between(start, end),
        )
        .group_by(TransactionRow.kind)
    )
    return {kind: Decimal(total or 0) for kind, total in rows}


async def by_category(
    session: AsyncSession, user_id: UUID, start: date, end: date
) -> list[CategorySpend]:
    """Spending per top-level category (sub-categories roll up), with monthly limits."""
    top = func.coalesce(CategoryRow.parent_id, CategoryRow.id)
    rows = await session.execute(
        select(top, func.sum(TransactionRow.amount))
        .select_from(TransactionRow)
        .outerjoin(CategoryRow, CategoryRow.id == TransactionRow.category_id)
        .where(
            TransactionRow.user_id == user_id,
            TransactionRow.kind == "expense",
            TransactionRow.date.between(start, end),
        )
        .group_by(top)
    )
    spent_by: dict[UUID | None, Decimal] = {c: Decimal(total or 0) for c, total in rows}
    categories = await session.scalars(
        select(CategoryRow).where(
            CategoryRow.user_id == user_id,
            CategoryRow.kind == "expense",
            CategoryRow.parent_id.is_(None),
        )
    )
    out = [
        CategorySpend(
            category_id=c.id,
            name=c.name,
            spent=spent_by.pop(c.id, Decimal(0)),
            limit=c.monthly_limit,
        )
        for c in categories
    ]
    out = [c for c in out if c.spent or c.limit]
    if None in spent_by:
        out.append(
            CategorySpend(category_id=None, name="Uncategorised", spent=spent_by[None], limit=None)
        )
    out.sort(key=lambda c: (-c.spent, c.name))
    return out


async def build_summary(
    session: AsyncSession, user_id: UUID, month: date, today: date, tz: ZoneInfo
) -> MonthSummary:
    start, end = maths.month_start(month), maths.month_end(month)
    totals = await month_totals(session, user_id, start, end)
    income, expenses = totals.get("income", Decimal(0)), totals.get("expense", Decimal(0))
    budget = await budget_for(session, user_id, start)
    left = maths.days_left(start, today)
    accounts = await Ledger(session, user_id).month_balances(start, today, tz)
    in_month = start <= today <= end
    return MonthSummary(
        month=start,
        total_balance=sum((a.closing for a in accounts), Decimal(0)),
        brought_forward=sum((a.brought_forward for a in accounts), Decimal(0)),
        accounts=accounts,
        income=income,
        expenses=expenses,
        saved=income - expenses,
        saved_percent=maths.saved_percent(income, expenses),
        budget=budget,
        budget_left=budget - expenses if budget else None,
        today_spent=await spent(session, user_id, today, today) if in_month else Decimal(0),
        daily_budget=maths.daily_budget(budget, start) if budget else None,
        safe_per_day=maths.safe_per_day(budget, expenses, left) if budget else None,
        days_left=left,
        by_category=await by_category(session, user_id, start, end),
    )


async def build_report(session: AsyncSession, user_id: UUID, month: date) -> Report:
    start, end = maths.month_start(month), maths.month_end(month)
    t = TransactionRow
    daily_rows = await session.execute(
        select(t.date, func.sum(t.amount))
        .where(t.user_id == user_id, t.kind == "expense", t.date.between(start, end))
        .group_by(t.date)
    )
    per_day = {d: Decimal(v or 0) for d, v in daily_rows}
    days = [start + timedelta(days=i) for i in range((end - start).days + 1)]

    merchant = func.nullif(func.trim(t.merchant), "")
    merchant_rows = await session.execute(
        select(merchant, func.sum(t.amount), func.count())
        .where(
            t.user_id == user_id,
            t.kind == "expense",
            t.date.between(start, end),
            merchant.is_not(None),
        )
        .group_by(merchant)
        .order_by(func.sum(t.amount).desc())
        .limit(8)
    )

    first = maths.add_months(start, -5)
    month_col = func.date_trunc("month", t.date).cast(t.date.type)
    month_rows = await session.execute(
        select(month_col, t.kind, func.sum(t.amount))
        .where(t.user_id == user_id, t.kind != "transfer", t.date.between(first, end))
        .group_by(month_col, t.kind)
    )
    by_month: dict[date, dict[str, Decimal]] = {}
    for m, kind, total in month_rows:
        by_month.setdefault(m, {})[kind] = Decimal(total or 0)
    months = [maths.add_months(first, i) for i in range(6)]

    return Report(
        month=start,
        by_category=await by_category(session, user_id, start, end),
        daily=[DaySpend(date=d, spent=per_day.get(d, Decimal(0))) for d in days],
        merchants=[
            MerchantSpend(merchant=m, spent=Decimal(v or 0), count=n) for m, v, n in merchant_rows
        ],
        months=[
            MonthTotals(
                month=m,
                income=by_month.get(m, {}).get("income", Decimal(0)),
                expenses=by_month.get(m, {}).get("expense", Decimal(0)),
            )
            for m in months
        ],
    )
