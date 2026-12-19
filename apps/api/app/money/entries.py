"""Expense, income and transfer entries."""

import csv
import io
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.crud import Owned
from app.core.errors import invalid, not_found
from app.money.ledger import Ledger
from app.money.models import AccountRow, CategoryRow, TransactionRow
from app.money.schemas import Entry, EntryCreate, EntryKind, EntryPage, EntryUpdate

ToAccount = aliased(AccountRow)


class EntryFilter:
    def __init__(
        self,
        start: date | None = None,
        end: date | None = None,
        kind: EntryKind | None = None,
        account_id: UUID | None = None,
        category_id: UUID | None = None,
        q: str | None = None,
        min_amount: Decimal | None = None,
        max_amount: Decimal | None = None,
    ) -> None:
        self.start, self.end, self.kind = start, end, kind
        self.account_id, self.category_id, self.q = account_id, category_id, q
        self.min_amount, self.max_amount = min_amount, max_amount

    def apply(self, stmt: Any) -> Any:
        t = TransactionRow
        if self.start:
            stmt = stmt.where(t.date >= self.start)
        if self.end:
            stmt = stmt.where(t.date <= self.end)
        if self.kind:
            stmt = stmt.where(t.kind == self.kind)
        if self.account_id:
            stmt = stmt.where(
                or_(t.account_id == self.account_id, t.to_account_id == self.account_id)
            )
        if self.category_id:
            # A parent category includes its sub-categories.
            subs = select(CategoryRow.id).where(CategoryRow.parent_id == self.category_id)
            stmt = stmt.where(or_(t.category_id == self.category_id, t.category_id.in_(subs)))
        if self.q:
            like = f"%{self.q.strip().replace('%', r'\%').replace('_', r'\_')}%"
            stmt = stmt.where(or_(t.merchant.ilike(like), t.note.ilike(like)))
        if self.min_amount is not None:
            stmt = stmt.where(t.amount >= self.min_amount)
        if self.max_amount is not None:
            stmt = stmt.where(t.amount <= self.max_amount)
        return stmt


class EntryService:
    def __init__(self, session: AsyncSession, user_id: UUID) -> None:
        self.session = session
        self.user_id = user_id
        self.rows = Owned(session, user_id, TransactionRow, "Entry")
        self.ledger = Ledger(session, user_id)

    def _select(self) -> Any:
        t = TransactionRow
        return (
            select(t, AccountRow.name, ToAccount.name, CategoryRow.name)
            .join(AccountRow, AccountRow.id == t.account_id)
            .outerjoin(ToAccount, ToAccount.id == t.to_account_id)
            .outerjoin(CategoryRow, CategoryRow.id == t.category_id)
            .where(t.user_id == self.user_id)
        )

    async def page(self, f: EntryFilter, limit: int = 50, offset: int = 0) -> EntryPage:
        t = TransactionRow
        total = await self.session.scalar(
            f.apply(select(func.count()).select_from(t).where(t.user_id == self.user_id))
        )
        rows = await self.session.execute(
            f.apply(self._select())
            .order_by(t.date.desc(), t.time.desc().nulls_last(), t.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        return EntryPage(items=[_entry(r[0], r[1], r[2], r[3]) for r in rows], total=total or 0)

    async def get(self, entry_id: UUID) -> Entry:
        row = (
            await self.session.execute(self._select().where(TransactionRow.id == entry_id))
        ).first()
        if row is None:
            raise not_found("Entry")
        return _entry(row[0], row[1], row[2], row[3])

    async def create(self, data: EntryCreate, **extra: Any) -> Entry:
        await self._check(data.kind, data.account_id, data.to_account_id, data.category_id)
        values = data.model_dump()
        if data.kind != "transfer" and data.category_id is None and data.merchant:
            values["category_id"] = await self.ledger.classify(data.merchant, data.kind)
        row = await self.rows.add(**values, **extra)
        return await self.get(row.id)

    async def update(self, entry_id: UUID, data: EntryUpdate) -> Entry:
        row = await self.rows.get(entry_id)
        changes = data.model_dump(exclude_unset=True)
        account = changes.get("account_id", row.account_id)
        to_account = changes.get("to_account_id", row.to_account_id)
        category = changes.get("category_id", row.category_id)
        if row.kind == "transfer" and (to_account is None or to_account == account):
            raise invalid("A transfer needs two different accounts")
        if row.kind != "transfer":
            changes.pop("to_account_id", None)
        await self._check(
            row.kind, account, to_account if row.kind == "transfer" else None, category
        )
        await self.rows.patch(
            entry_id, changes, {"amount", "account_id", "date", "merchant", "note"}
        )
        return await self.get(entry_id)

    async def delete(self, entry_id: UUID) -> None:
        await self.rows.delete(entry_id)

    async def _check(
        self, kind: str, account: UUID, to_account: UUID | None, category: UUID | None
    ) -> None:
        await self.ledger.check_account(account)
        await self.ledger.check_account(to_account)
        if kind == "transfer":
            if category is not None:
                raise invalid("Transfers have no category")
        else:
            await self.ledger.check_category(category, kind)

    async def export_csv(self, f: EntryFilter) -> str:
        t = TransactionRow
        rows = await self.session.execute(f.apply(self._select()).order_by(t.date, t.created_at))
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(
            [
                "Date",
                "Time",
                "Type",
                "Amount",
                "Account",
                "To account",
                "Category",
                "Merchant",
                "Note",
            ]
        )
        for r in rows:
            e = _entry(r[0], r[1], r[2], r[3])
            writer.writerow(
                [
                    e.date.isoformat(),
                    e.time.strftime("%H:%M") if e.time else "",
                    e.kind,
                    f"{e.amount:.2f}",
                    e.account,
                    e.to_account or "",
                    e.category or "",
                    _safe(e.merchant),
                    _safe(e.note),
                ]
            )
        return out.getvalue()


def _safe(text: str) -> str:
    """Stop spreadsheet apps running a cell as a formula (CSV injection)."""
    return f"'{text}" if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def _entry(
    row: TransactionRow, account: str, to_account: str | None, category: str | None
) -> Entry:
    return Entry(
        id=row.id,
        kind=row.kind,
        amount=row.amount,
        account_id=row.account_id,
        account=account,
        to_account_id=row.to_account_id,
        to_account=to_account,
        category_id=row.category_id,
        category=category,
        merchant=row.merchant,
        note=row.note,
        date=row.date,
        time=row.time,
        bill_id=row.bill_id,
        receipt_path=row.receipt_path,
    )
