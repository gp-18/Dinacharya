"""Recurring bills (SPEC 3.10): due dates, status and paying, which records the expense."""

from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import Owned
from app.core.errors import invalid
from app.core.recurrence import RecurrenceError, occurrences, validate
from app.money.entries import EntryService
from app.money.ledger import Ledger
from app.money.models import BillPaymentRow, BillRow
from app.money.schemas import (
    Bill,
    BillCreate,
    BillDue,
    BillPay,
    BillStatus,
    BillUpdate,
    Entry,
    EntryCreate,
)

OVERDUE_DAYS = 60  # unpaid dues older than this stop nagging
AUTOPAY_DAYS = 7


def status_of(due: date, today: date) -> BillStatus:
    return "overdue" if due < today else "due_today" if due == today else "upcoming"


class BillService:
    def __init__(self, session: AsyncSession, user_id: UUID) -> None:
        self.session = session
        self.user_id = user_id
        self.rows = Owned(session, user_id, BillRow, "Bill")
        self.ledger = Ledger(session, user_id)

    async def _paid(self, bill_ids: list[UUID]) -> set[tuple[UUID, date]]:
        if not bill_ids:
            return set()
        rows = await self.session.execute(
            select(BillPaymentRow.bill_id, BillPaymentRow.due_date).where(
                BillPaymentRow.user_id == self.user_id, BillPaymentRow.bill_id.in_(bill_ids)
            )
        )
        return {(b, d) for b, d in rows}

    async def dues(
        self, lo: date, hi: date, today: date, with_overdue: bool = True
    ) -> list[BillDue]:
        """Unpaid due dates in [lo, hi], plus older overdue ones when asked."""
        bills = await self.rows.all(BillRow.archived.is_(False), BillRow.start_date <= hi)
        paid = await self._paid([b.id for b in bills])
        start = min(lo, today - timedelta(days=OVERDUE_DAYS)) if with_overdue else lo
        out = []
        for b in bills:
            for d in occurrences(b.rrule, b.start_date, start, hi):
                if (b.id, d) in paid or (d < lo and d >= today):
                    continue  # before the window counts only when it is overdue
                out.append(
                    BillDue(
                        bill_id=b.id,
                        title=b.title,
                        amount=b.amount,
                        due_date=d,
                        status=status_of(d, today),
                    )
                )
        out.sort(key=lambda x: (x.due_date, x.title))
        return out

    async def list(self, today: date) -> list[Bill]:
        bills = await self.rows.all(order_by=[BillRow.start_date])
        paid = await self._paid([b.id for b in bills])
        out = []
        for b in bills:
            unpaid = [
                d
                for d in occurrences(
                    b.rrule,
                    b.start_date,
                    today - timedelta(days=OVERDUE_DAYS),
                    today + timedelta(days=400),
                )
                if (b.id, d) not in paid
            ]
            next_due = unpaid[0] if unpaid else None
            out.append(_bill(b, next_due, status_of(next_due, today) if next_due else "paid"))
        out.sort(key=lambda x: (x.archived, x.next_due or date.max, x.title))
        return out

    async def get(self, bill_id: UUID, today: date) -> Bill:
        await self.rows.get(bill_id)
        return next(b for b in await self.list(today) if b.id == bill_id)

    async def create(self, data: BillCreate, today: date) -> Bill:
        values = data.model_dump()
        values["rrule"] = self._rule(data.rrule, data.start_date)
        await self.ledger.check_account(data.account_id)
        await self.ledger.check_category(data.category_id, "expense")
        if data.category_id is None:
            bills = await self.ledger.category_by_name("Bills", "expense")
            values["category_id"] = bills.id if bills else None
        row = await self.rows.add(**values)
        return await self.get(row.id, today)

    async def update(self, bill_id: UUID, data: BillUpdate, today: date) -> Bill:
        changes = data.model_dump(exclude_unset=True)
        row = await self.rows.get(bill_id)
        if "rrule" in changes or "start_date" in changes:
            changes["rrule"] = self._rule(
                changes.get("rrule", row.rrule), changes.get("start_date") or row.start_date
            )
        await self.ledger.check_account(changes.get("account_id"))
        await self.ledger.check_category(changes.get("category_id"), "expense")
        await self.rows.patch(
            bill_id,
            changes,
            {"title", "amount", "start_date", "autopay", "remind_offsets", "archived"},
        )
        return await self.get(bill_id, today)

    async def delete(self, bill_id: UUID) -> None:
        """Past payments stay as expenses."""
        await self.rows.delete(bill_id)

    async def pay(self, bill_id: UUID, data: BillPay, today: date) -> Entry:
        bill = await self.rows.get(bill_id)
        if data.due_date not in occurrences(
            bill.rrule, bill.start_date, data.due_date, data.due_date
        ):
            raise invalid("That isn't one of this bill's due dates")
        if (bill.id, data.due_date) in await self._paid([bill.id]):
            raise invalid("That due date is already paid")
        account_id = data.account_id or bill.account_id
        if account_id is None:
            raise invalid("Choose the account it was paid from")
        entry = await EntryService(self.session, self.user_id).create(
            EntryCreate(
                kind="expense",
                amount=data.amount or bill.amount,
                account_id=account_id,
                category_id=bill.category_id,
                merchant=bill.title,
                note=f"Bill due {data.due_date:%d %b %Y}",
                date=data.date or today,
            ),
            bill_id=bill.id,
        )
        self.session.add(
            BillPaymentRow(
                user_id=self.user_id,
                bill_id=bill.id,
                due_date=data.due_date,
                transaction_id=entry.id,
            )
        )
        await self.session.flush()
        return entry

    async def unpay(self, bill_id: UUID, due_date: date) -> None:
        """Undo a payment: its expense goes too."""
        await self.rows.get(bill_id)
        payment = await self.session.scalar(
            select(BillPaymentRow).where(
                BillPaymentRow.user_id == self.user_id,
                BillPaymentRow.bill_id == bill_id,
                BillPaymentRow.due_date == due_date,
            )
        )
        if payment is None:
            raise invalid("That due date isn't paid")
        if payment.transaction_id:
            await EntryService(self.session, self.user_id).delete(payment.transaction_id)
        await self.session.execute(delete(BillPaymentRow).where(BillPaymentRow.id == payment.id))

    async def autopay(self, today: date) -> int:
        """Autopay bills record themselves on their due date (the cron calls this)."""
        count = 0
        for due in await self.dues(
            today - timedelta(days=AUTOPAY_DAYS), today, today, with_overdue=False
        ):
            bill = await self.rows.get(due.bill_id)
            if bill.autopay and bill.account_id:
                await self.pay(bill.id, BillPay(due_date=due.due_date, date=due.due_date), today)
                count += 1
        return count

    @staticmethod
    def _rule(rule: str | None, start: date) -> str | None:
        try:
            return validate(rule, start)
        except RecurrenceError as exc:
            raise invalid(str(exc)) from exc


def _bill(row: BillRow, next_due: date | None, status: BillStatus) -> Bill:
    return Bill(
        id=row.id,
        title=row.title,
        amount=row.amount,
        account_id=row.account_id,
        category_id=row.category_id,
        start_date=row.start_date,
        rrule=row.rrule,
        autopay=row.autopay,
        remind_offsets=row.remind_offsets,
        archived=row.archived,
        next_due=next_due,
        status=status,
    )
