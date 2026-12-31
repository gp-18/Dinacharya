import datetime as dt
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, PlainSerializer, model_validator

from app.core.schemas import Amount, Schema

AccountKind = Literal["bank", "cash", "card", "wallet"]
CategoryKind = Literal["expense", "income"]
EntryKind = Literal["expense", "income", "transfer"]
Name = Annotated[str, Field(min_length=1, max_length=60)]
Positive = Annotated[
    Decimal,
    Field(gt=0, max_digits=12, decimal_places=2),
    PlainSerializer(float, return_type=float, when_used="json"),
]
Offsets = Annotated[list[Annotated[int, Field(ge=0, le=43200)]], Field(max_length=5)]


# ---------- accounts ----------


class AccountCreate(Schema):
    name: Name
    kind: AccountKind = "bank"
    opening_balance: Amount = Decimal(0)
    due_day: int | None = Field(default=None, ge=1, le=31, description="Cards: the bill's due day")


class AccountUpdate(Schema):
    name: Name | None = None
    kind: AccountKind | None = None
    opening_balance: Amount | None = None
    due_day: int | None = Field(default=None, ge=1, le=31)
    archived: bool | None = None
    sort_order: int | None = Field(default=None, ge=0, le=999)


class Account(Schema):
    id: UUID
    name: str
    kind: AccountKind
    opening_balance: Amount
    due_day: int | None
    archived: bool
    sort_order: int
    balance: Amount = Field(description="Opening + income - expenses ± transfers")
    entries: int


# ---------- categories ----------


class CategoryCreate(Schema):
    name: Annotated[str, Field(min_length=1, max_length=40)]
    kind: CategoryKind = "expense"
    parent_id: UUID | None = None
    color: str | None = Field(default=None, max_length=10)
    monthly_limit: Positive | None = None


class CategoryUpdate(Schema):
    name: Annotated[str, Field(min_length=1, max_length=40)] | None = None
    parent_id: UUID | None = None
    color: str | None = Field(default=None, max_length=10)
    monthly_limit: Positive | None = None
    archived: bool | None = None
    sort_order: int | None = Field(default=None, ge=0, le=999)


class Category(Schema):
    id: UUID
    name: str
    kind: CategoryKind
    parent_id: UUID | None
    color: str | None
    monthly_limit: Amount | None
    archived: bool
    sort_order: int


class CategoryOrder(Schema):
    ids: list[UUID] = Field(max_length=200)


# ---------- transactions ----------


class EntryBase(Schema):
    amount: Positive
    account_id: UUID = Field(description="Paid from, received in, or transferred from")
    to_account_id: UUID | None = Field(default=None, description="Transfers only")
    category_id: UUID | None = None
    merchant: str = Field(default="", max_length=120)
    note: str = Field(default="", max_length=300)
    date: dt.date
    time: dt.time | None = None


class EntryCreate(EntryBase):
    kind: EntryKind

    @model_validator(mode="after")
    def _transfer_shape(self) -> "EntryCreate":
        if self.kind == "transfer":
            if self.to_account_id is None or self.to_account_id == self.account_id:
                raise ValueError("A transfer needs two different accounts")
            self.category_id = None
        else:
            self.to_account_id = None
        return self


class EntryUpdate(Schema):
    amount: Positive | None = None
    account_id: UUID | None = None
    to_account_id: UUID | None = None
    category_id: UUID | None = None
    merchant: str | None = Field(default=None, max_length=120)
    note: str | None = Field(default=None, max_length=300)
    date: dt.date | None = None
    time: dt.time | None = None
    receipt_path: str | None = Field(
        default=None, max_length=300, pattern=r"^[0-9a-f-]{36}/[\w./-]+$"
    )


class Entry(Schema):
    id: UUID
    kind: EntryKind
    amount: Amount
    account_id: UUID
    account: str
    to_account_id: UUID | None
    to_account: str | None
    category_id: UUID | None
    category: str | None
    merchant: str
    note: str
    date: dt.date
    time: dt.time | None
    bill_id: UUID | None
    receipt_path: str | None


class EntryPage(Schema):
    items: list[Entry]
    total: int


# ---------- rules ----------


class RuleCreate(Schema):
    match_text: Annotated[str, Field(min_length=2, max_length=60)]
    category_id: UUID


class Rule(Schema):
    id: UUID
    match_text: str
    category_id: UUID
    category: str


# ---------- budget and summary ----------


class BudgetSet(Schema):
    month: dt.date = Field(description="Any day of the month it starts from")
    amount: Positive | None = Field(description="None removes the budget from this month on")


class CategorySpend(Schema):
    category_id: UUID | None
    name: str
    spent: Amount
    limit: Amount | None


class AccountMonth(Schema):
    """One account over one month. Before `first_month` it wasn't tracked: all zeros."""

    account_id: UUID
    first_month: dt.date = Field(description="The month it was added, or of its first entry")
    brought_forward: Amount = Field(
        description="Last month's closing balance; the opening amount in `first_month`"
    )
    money_in: Amount = Field(description="Income and transfers in")
    money_out: Amount = Field(description="Expenses and transfers out")
    closing: Amount = Field(description="At the end of the month, or so far")


class MonthSummary(Schema):
    month: dt.date
    total_balance: Amount = Field(description="At the end of the month, or so far")
    brought_forward: Amount = Field(description="What all accounts started the month with")
    accounts: list[AccountMonth] = Field(description="Every account that isn't archived")
    income: Amount
    expenses: Amount
    saved: Amount
    saved_percent: int | None
    budget: Amount | None
    budget_left: Amount | None
    today_spent: Amount
    daily_budget: Amount | None
    safe_per_day: Amount | None = Field(description="(budget - spent) / days left, from today")
    days_left: int
    by_category: list[CategorySpend]


# ---------- bills ----------


class BillCreate(Schema):
    title: Annotated[str, Field(min_length=1, max_length=120)]
    amount: Positive
    account_id: UUID | None = None
    category_id: UUID | None = None
    start_date: dt.date = Field(description="The first due date")
    rrule: str | None = Field(default="FREQ=MONTHLY", description="None for a one-off bill")
    autopay: bool = False
    remind_offsets: Offsets = Field(default_factory=lambda: [1440, 0])


class BillUpdate(Schema):
    title: Annotated[str, Field(min_length=1, max_length=120)] | None = None
    amount: Positive | None = None
    account_id: UUID | None = None
    category_id: UUID | None = None
    start_date: dt.date | None = None
    rrule: str | None = None
    autopay: bool | None = None
    remind_offsets: Offsets | None = None
    archived: bool | None = None


BillStatus = Literal["paid", "overdue", "due_today", "upcoming"]


class Bill(Schema):
    id: UUID
    title: str
    amount: Amount
    account_id: UUID | None
    category_id: UUID | None
    start_date: dt.date
    rrule: str | None
    autopay: bool
    remind_offsets: list[int]
    archived: bool
    next_due: dt.date | None = Field(description="The earliest unpaid due date")
    status: BillStatus


class BillDue(Schema):
    bill_id: UUID
    title: str
    amount: Amount
    due_date: dt.date
    status: BillStatus


class Subscription(Schema):
    """A monthly payment found in the entries that isn't a bill yet."""

    key: str
    merchant: str
    amount: Amount = Field(description="The latest payment")
    months: int = Field(description="Payments in a row, a month apart")
    next_due: dt.date
    account_id: UUID | None
    category_id: UUID | None


class BillPay(Schema):
    due_date: dt.date
    amount: Positive | None = Field(default=None, description="Defaults to the bill's amount")
    account_id: UUID | None = None
    date: dt.date | None = Field(default=None, description="When it was paid; defaults to today")


# ---------- jars ----------


class JarCreate(Schema):
    name: Annotated[str, Field(min_length=1, max_length=80)]
    target: Positive
    goal_id: UUID | None = None
    trip_id: UUID | None = None


class JarUpdate(Schema):
    name: Annotated[str, Field(min_length=1, max_length=80)] | None = None
    target: Positive | None = None
    goal_id: UUID | None = None
    trip_id: UUID | None = None
    archived: bool | None = None


class Jar(Schema):
    id: UUID
    name: str
    target: Amount
    saved: Amount
    goal_id: UUID | None
    trip_id: UUID | None
    archived: bool


class JarMove(Schema):
    amount: Annotated[Decimal, Field(max_digits=12, decimal_places=2)] = Field(
        description="Positive puts money in, negative takes it out"
    )
    date: dt.date | None = None
    note: str = Field(default="", max_length=200)


# ---------- splits ----------


class ShareIn(Schema):
    person: Annotated[str, Field(min_length=1, max_length=80)] = Field(
        description="A name; new names are added"
    )
    amount: Positive
    owed_by: Literal["them", "me"] = "them"


class SplitCreate(Schema):
    title: Annotated[str, Field(min_length=1, max_length=120)]
    date: dt.date | None = None
    transaction_id: UUID | None = None
    shares: list[ShareIn] = Field(min_length=1, max_length=20)


class Share(Schema):
    id: UUID
    person_id: UUID
    person: str
    amount: Amount
    owed_by: Literal["them", "me"]
    settled_on: dt.date | None


class Split(Schema):
    id: UUID
    title: str
    date: dt.date
    transaction_id: UUID | None
    shares: list[Share]


class Balance(Schema):
    person_id: UUID
    person: str
    net: Amount = Field(description="Positive: they owe you. Negative: you owe them.")


class SplitsOverview(Schema):
    owed_to_you: Amount
    you_owe: Amount
    people: list[Balance]
    splits: list[Split]


# ---------- import ----------


DateFormat = Literal["auto", "dmy", "mdy", "ymd"]


class ImportMapping(Schema):
    date: int | None = Field(default=None, ge=0, description="Column index")
    description: int | None = Field(default=None, ge=0)
    amount: int | None = Field(
        default=None, ge=0, description="One signed column (negative = spent)"
    )
    debit: int | None = Field(
        default=None, ge=0, description="Or separate money-out / money-in columns"
    )
    credit: int | None = Field(default=None, ge=0)
    category: int | None = Field(default=None, ge=0, description="Old app exports: a category name")
    kind: int | None = Field(
        default=None, ge=0, description="Old app exports: 'expense' / 'income'"
    )
    date_format: DateFormat = "auto"


class ImportPreview(Schema):
    headers: list[str]
    rows: list[list[str]] = Field(description="Up to 10 sample rows")
    total_rows: int
    guess: ImportMapping


class ImportResult(Schema):
    added: int
    duplicates: int
    skipped: int = Field(description="Rows without a readable date or amount")
    categorised: int


# ---------- reports ----------


class DaySpend(Schema):
    date: dt.date
    spent: Amount


class MerchantSpend(Schema):
    merchant: str
    spent: Amount
    count: int


class MonthTotals(Schema):
    month: dt.date
    income: Amount
    expenses: Amount


class Report(Schema):
    month: dt.date
    by_category: list[CategorySpend]
    daily: list[DaySpend]
    merchants: list[MerchantSpend]
    months: list[MonthTotals] = Field(description="The last 6 months, oldest first")
