"""Money tables (SPEC 3.10, 6). Amounts are always positive; `kind` gives the direction."""

import datetime as dt
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Boolean, ForeignKey, Numeric, SmallInteger, String
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned

Money = Numeric(12, 2)


class AccountRow(UserOwned, Base):
    __tablename__ = "accounts"

    name: Mapped[str] = mapped_column(String(60))
    kind: Mapped[str] = mapped_column(String(6), default="bank")
    opening_balance: Mapped[Decimal] = mapped_column(Money, default=Decimal(0))
    due_day: Mapped[int | None] = mapped_column(SmallInteger)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)


class CategoryRow(UserOwned, Base):
    __tablename__ = "categories"

    name: Mapped[str] = mapped_column(String(40))
    kind: Mapped[str] = mapped_column(String(7))
    parent_id: Mapped[UUID | None] = mapped_column(ForeignKey("categories.id", ondelete="SET NULL"))
    color: Mapped[str | None] = mapped_column(String(10))
    monthly_limit: Mapped[Decimal | None] = mapped_column(Money)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)


class TransactionRow(UserOwned, Base):
    __tablename__ = "transactions"

    kind: Mapped[str] = mapped_column(String(8))
    account_id: Mapped[UUID] = mapped_column(ForeignKey("accounts.id", ondelete="CASCADE"))
    to_account_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("accounts.id", ondelete="CASCADE")
    )
    amount: Mapped[Decimal] = mapped_column(Money)
    category_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL")
    )
    merchant: Mapped[str] = mapped_column(String(120), default="")
    note: Mapped[str] = mapped_column(String(300), default="")
    date: Mapped[dt.date]
    time: Mapped[dt.time | None]
    bill_id: Mapped[UUID | None] = mapped_column(ForeignKey("bills.id", ondelete="SET NULL"))
    receipt_path: Mapped[str | None] = mapped_column(String(300))
    import_hash: Mapped[str | None] = mapped_column(String(64))


class RuleRow(UserOwned, Base):
    """Statement import and quick add: a merchant text that picks a category."""

    __tablename__ = "categorize_rules"

    match_text: Mapped[str] = mapped_column(String(60))
    category_id: Mapped[UUID] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"))


class BillRow(UserOwned, Base):
    __tablename__ = "bills"

    title: Mapped[str] = mapped_column(String(120))
    amount: Mapped[Decimal] = mapped_column(Money)
    account_id: Mapped[UUID | None] = mapped_column(ForeignKey("accounts.id", ondelete="SET NULL"))
    category_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL")
    )
    start_date: Mapped[dt.date]
    rrule: Mapped[str | None] = mapped_column(String(200))
    autopay: Mapped[bool] = mapped_column(Boolean, default=False)
    remind_offsets: Mapped[list[int]] = mapped_column(ARRAY(SmallInteger), default=list)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)


class BillPaymentRow(UserOwned, Base):
    __tablename__ = "bill_payments"

    bill_id: Mapped[UUID] = mapped_column(ForeignKey("bills.id", ondelete="CASCADE"))
    due_date: Mapped[dt.date]
    transaction_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE")
    )


class BudgetRow(UserOwned, Base):
    """The overall monthly budget from `month` on, until a later row replaces it."""

    __tablename__ = "budgets"

    month: Mapped[dt.date]
    amount: Mapped[Decimal] = mapped_column(Money)


class JarRow(UserOwned, Base):
    __tablename__ = "savings_jars"

    name: Mapped[str] = mapped_column(String(80))
    target: Mapped[Decimal] = mapped_column(Money)
    goal_id: Mapped[UUID | None] = mapped_column(ForeignKey("goals.id", ondelete="SET NULL"))
    trip_id: Mapped[UUID | None] = mapped_column(ForeignKey("trips.id", ondelete="SET NULL"))
    archived: Mapped[bool] = mapped_column(Boolean, default=False)


class JarMoveRow(UserOwned, Base):
    __tablename__ = "jar_moves"

    jar_id: Mapped[UUID] = mapped_column(ForeignKey("savings_jars.id", ondelete="CASCADE"))
    amount: Mapped[Decimal] = mapped_column(Money)  # negative takes money out
    date: Mapped[dt.date]
    note: Mapped[str] = mapped_column(String(200), default="")


class SplitRow(UserOwned, Base):
    __tablename__ = "splits"

    title: Mapped[str] = mapped_column(String(120))
    date: Mapped[dt.date]
    transaction_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL")
    )


class SplitShareRow(UserOwned, Base):
    """`owed_by` is 'them' (a friend owes me) or 'me' (I owe them)."""

    __tablename__ = "split_shares"

    split_id: Mapped[UUID] = mapped_column(ForeignKey("splits.id", ondelete="CASCADE"))
    person_id: Mapped[UUID] = mapped_column(ForeignKey("people.id", ondelete="CASCADE"))
    amount: Mapped[Decimal] = mapped_column(Money)
    owed_by: Mapped[str] = mapped_column(String(4), default="them")
    settled_on: Mapped[dt.date | None]
