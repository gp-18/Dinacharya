"""Money API (SPEC 3.10): /api/money/..."""

from datetime import date
from decimal import Decimal
from typing import Annotated
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

import app.money.hooks  # noqa: F401  (calendar, attention, coming, reminders, quick add, bot, progress)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid
from app.core.rate_limit import WRITE
from app.money import importer
from app.money.bills import BillService
from app.money.entries import EntryFilter, EntryService
from app.money.ledger import Ledger
from app.money.savings import JarService, SplitService
from app.money.schemas import (
    Account,
    AccountCreate,
    AccountUpdate,
    Bill,
    BillCreate,
    BillDue,
    BillPay,
    BillUpdate,
    BudgetSet,
    Category,
    CategoryCreate,
    CategoryOrder,
    CategoryUpdate,
    Entry,
    EntryCreate,
    EntryKind,
    EntryPage,
    EntryUpdate,
    ImportMapping,
    ImportPreview,
    ImportResult,
    Jar,
    JarCreate,
    JarMove,
    JarUpdate,
    MonthSummary,
    Report,
    Rule,
    RuleCreate,
    Split,
    SplitCreate,
    SplitsOverview,
    Subscription,
)
from app.money.subscriptions import find_subscriptions
from app.money.summary import build_report, build_summary, set_budget
from app.profiles.deps import get_profile, get_today
from app.profiles.schemas import Profile

router = APIRouter(prefix="/api/money", tags=["money"])

Session = Annotated[AsyncSession, Depends(get_session)]
User = Annotated[CurrentUser, Depends(get_current_user)]
Today = Annotated[date, Depends(get_today)]


def get_tz(profile: Annotated[Profile, Depends(get_profile)]) -> ZoneInfo:
    return ZoneInfo(profile.timezone)


Tz = Annotated[ZoneInfo, Depends(get_tz)]


def _no_content() -> Response:
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- summary, budget, reports ----------


@router.get("/summary", response_model=MonthSummary, operation_id="getMoneySummary")
async def summary(
    session: Session, user: User, today: Today, tz: Tz, month: date | None = None
) -> MonthSummary:
    await Ledger(session, user.id).ensure_defaults()
    return await build_summary(session, user.id, month or today, today, tz)


@router.put("/budget", response_model=MonthSummary, operation_id="setBudget", dependencies=WRITE)
async def put_budget(
    body: BudgetSet, session: Session, user: User, today: Today, tz: Tz
) -> MonthSummary:
    await set_budget(session, user.id, body.month, body.amount)
    return await build_summary(session, user.id, body.month, today, tz)


@router.get("/reports", response_model=Report, operation_id="getMoneyReport")
async def report(session: Session, user: User, today: Today, month: date | None = None) -> Report:
    return await build_report(session, user.id, month or today)


# ---------- accounts ----------


@router.get("/accounts", response_model=list[Account], operation_id="listAccounts")
async def list_accounts(session: Session, user: User) -> list[Account]:
    return await Ledger(session, user.id).list_accounts()


@router.post(
    "/accounts",
    response_model=Account,
    status_code=201,
    operation_id="createAccount",
    dependencies=WRITE,
)
async def create_account(body: AccountCreate, session: Session, user: User) -> Account:
    return await Ledger(session, user.id).create_account(body)


@router.patch(
    "/accounts/{account_id}",
    response_model=Account,
    operation_id="updateAccount",
    dependencies=WRITE,
)
async def update_account(
    account_id: UUID, body: AccountUpdate, session: Session, user: User
) -> Account:
    return await Ledger(session, user.id).update_account(account_id, body)


@router.delete(
    "/accounts/{account_id}", status_code=204, operation_id="deleteAccount", dependencies=WRITE
)
async def delete_account(account_id: UUID, session: Session, user: User) -> Response:
    await Ledger(session, user.id).delete_account(account_id)
    return _no_content()


# ---------- categories and rules ----------


@router.get("/categories", response_model=list[Category], operation_id="listCategories")
async def list_categories(session: Session, user: User) -> list[Category]:
    return await Ledger(session, user.id).list_categories()


@router.post(
    "/categories",
    response_model=Category,
    status_code=201,
    operation_id="createCategory",
    dependencies=WRITE,
)
async def create_category(body: CategoryCreate, session: Session, user: User) -> Category:
    ledger = Ledger(session, user.id)
    await ledger.ensure_defaults()
    return await ledger.create_category(body)


@router.patch(
    "/categories/{category_id}",
    response_model=Category,
    operation_id="updateCategory",
    dependencies=WRITE,
)
async def update_category(
    category_id: UUID, body: CategoryUpdate, session: Session, user: User
) -> Category:
    return await Ledger(session, user.id).update_category(category_id, body)


@router.put(
    "/categories/order",
    response_model=list[Category],
    operation_id="reorderCategories",
    dependencies=WRITE,
)
async def reorder_categories(body: CategoryOrder, session: Session, user: User) -> list[Category]:
    return await Ledger(session, user.id).reorder_categories(body.ids)


@router.delete(
    "/categories/{category_id}", status_code=204, operation_id="deleteCategory", dependencies=WRITE
)
async def delete_category(category_id: UUID, session: Session, user: User) -> Response:
    await Ledger(session, user.id).delete_category(category_id)
    return _no_content()


@router.get("/rules", response_model=list[Rule], operation_id="listRules")
async def list_rules(session: Session, user: User) -> list[Rule]:
    return await Ledger(session, user.id).list_rules()


@router.post(
    "/rules", response_model=Rule, status_code=201, operation_id="createRule", dependencies=WRITE
)
async def create_rule(body: RuleCreate, session: Session, user: User) -> Rule:
    return await Ledger(session, user.id).create_rule(body)


@router.delete("/rules/{rule_id}", status_code=204, operation_id="deleteRule", dependencies=WRITE)
async def delete_rule(rule_id: UUID, session: Session, user: User) -> Response:
    await Ledger(session, user.id).rules.delete(rule_id)
    return _no_content()


# ---------- entries ----------


def entry_filter(
    start: date | None = None,
    end: date | None = None,
    kind: EntryKind | None = None,
    account_id: UUID | None = None,
    category_id: UUID | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    min_amount: Annotated[Decimal | None, Query(ge=0)] = None,
    max_amount: Annotated[Decimal | None, Query(ge=0)] = None,
) -> EntryFilter:
    return EntryFilter(start, end, kind, account_id, category_id, q, min_amount, max_amount)


Filter = Annotated[EntryFilter, Depends(entry_filter)]


@router.get("/entries", response_model=EntryPage, operation_id="listEntries")
async def list_entries(
    session: Session,
    user: User,
    f: Filter,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> EntryPage:
    return await EntryService(session, user.id).page(f, limit, offset)


@router.get("/entries/export", operation_id="exportEntries", response_class=Response)
async def export_entries(session: Session, user: User, f: Filter) -> Response:
    """All matching entries as CSV."""
    body = await EntryService(session, user.id).export_csv(f)
    return Response(
        content=body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="dinacharya-money.csv"'},
    )


@router.post(
    "/entries",
    response_model=Entry,
    status_code=201,
    operation_id="createEntry",
    dependencies=WRITE,
)
async def create_entry(body: EntryCreate, session: Session, user: User) -> Entry:
    return await EntryService(session, user.id).create(body)


@router.patch(
    "/entries/{entry_id}", response_model=Entry, operation_id="updateEntry", dependencies=WRITE
)
async def update_entry(entry_id: UUID, body: EntryUpdate, session: Session, user: User) -> Entry:
    if body.receipt_path and not body.receipt_path.startswith(f"{user.id}/"):
        raise invalid("Receipts live in your own folder")
    return await EntryService(session, user.id).update(entry_id, body)


@router.delete(
    "/entries/{entry_id}", status_code=204, operation_id="deleteEntry", dependencies=WRITE
)
async def delete_entry(entry_id: UUID, session: Session, user: User) -> Response:
    await EntryService(session, user.id).delete(entry_id)
    return _no_content()


# ---------- import ----------


@router.post(
    "/import/preview",
    response_model=ImportPreview,
    operation_id="previewImport",
    dependencies=WRITE,
)
async def import_preview(file: Annotated[UploadFile, File()], user: User) -> ImportPreview:
    return importer.preview(file.filename or "", await file.read(importer.MAX_BYTES + 1))


@router.post(
    "/import", response_model=ImportResult, operation_id="importStatement", dependencies=WRITE
)
async def import_statement(
    file: Annotated[UploadFile, File()],
    account_id: Annotated[UUID, Form()],
    mapping: Annotated[str, Form(description="ImportMapping as JSON")],
    session: Session,
    user: User,
) -> ImportResult:
    try:
        parsed = ImportMapping.model_validate_json(mapping)
    except ValidationError as exc:
        raise invalid("The column mapping isn't valid") from exc
    data = await file.read(importer.MAX_BYTES + 1)
    return await importer.commit(session, user.id, account_id, file.filename or "", data, parsed)


# ---------- bills ----------


@router.get("/bills", response_model=list[Bill], operation_id="listBills")
async def list_bills(session: Session, user: User, today: Today) -> list[Bill]:
    return await BillService(session, user.id).list(today)


@router.get("/bills/due", response_model=list[BillDue], operation_id="listBillDues")
async def bill_dues(
    session: Session, user: User, today: Today, start: date, end: date
) -> list[BillDue]:
    if (end - start).days > 400 or end < start:
        raise invalid("Ask for at most 400 days")
    return await BillService(session, user.id).dues(start, end, today)


@router.get("/subscriptions", response_model=list[Subscription], operation_id="findSubscriptions")
async def subscriptions(session: Session, user: User, today: Today) -> list[Subscription]:
    """Monthly payments in the entries that aren't bills yet (3+ months in a row)."""
    return await find_subscriptions(session, user.id, today)


@router.post(
    "/bills", response_model=Bill, status_code=201, operation_id="createBill", dependencies=WRITE
)
async def create_bill(body: BillCreate, session: Session, user: User, today: Today) -> Bill:
    return await BillService(session, user.id).create(body, today)


@router.patch(
    "/bills/{bill_id}", response_model=Bill, operation_id="updateBill", dependencies=WRITE
)
async def update_bill(
    bill_id: UUID, body: BillUpdate, session: Session, user: User, today: Today
) -> Bill:
    return await BillService(session, user.id).update(bill_id, body, today)


@router.delete("/bills/{bill_id}", status_code=204, operation_id="deleteBill", dependencies=WRITE)
async def delete_bill(bill_id: UUID, session: Session, user: User) -> Response:
    await BillService(session, user.id).delete(bill_id)
    return _no_content()


@router.post(
    "/bills/{bill_id}/pay",
    response_model=Entry,
    status_code=201,
    operation_id="payBill",
    dependencies=WRITE,
)
async def pay_bill(
    bill_id: UUID, body: BillPay, session: Session, user: User, today: Today
) -> Entry:
    return await BillService(session, user.id).pay(bill_id, body, today)


@router.delete(
    "/bills/{bill_id}/pay", status_code=204, operation_id="unpayBill", dependencies=WRITE
)
async def unpay_bill(bill_id: UUID, due_date: date, session: Session, user: User) -> Response:
    await BillService(session, user.id).unpay(bill_id, due_date)
    return _no_content()


# ---------- jars ----------


@router.get("/jars", response_model=list[Jar], operation_id="listJars")
async def list_jars(session: Session, user: User) -> list[Jar]:
    return await JarService(session, user.id).list()


@router.post(
    "/jars", response_model=Jar, status_code=201, operation_id="createJar", dependencies=WRITE
)
async def create_jar(body: JarCreate, session: Session, user: User) -> Jar:
    return await JarService(session, user.id).create(body)


@router.patch("/jars/{jar_id}", response_model=Jar, operation_id="updateJar", dependencies=WRITE)
async def update_jar(jar_id: UUID, body: JarUpdate, session: Session, user: User) -> Jar:
    return await JarService(session, user.id).update(jar_id, body)


@router.delete("/jars/{jar_id}", status_code=204, operation_id="deleteJar", dependencies=WRITE)
async def delete_jar(jar_id: UUID, session: Session, user: User) -> Response:
    await JarService(session, user.id).delete(jar_id)
    return _no_content()


@router.post("/jars/{jar_id}/moves", response_model=Jar, operation_id="moveJar", dependencies=WRITE)
async def move_jar(jar_id: UUID, body: JarMove, session: Session, user: User, today: Today) -> Jar:
    return await JarService(session, user.id).move(jar_id, body, today)


# ---------- splits ----------


@router.get("/splits", response_model=SplitsOverview, operation_id="getSplits")
async def splits(session: Session, user: User) -> SplitsOverview:
    return await SplitService(session, user.id).overview()


@router.post(
    "/splits", response_model=Split, status_code=201, operation_id="createSplit", dependencies=WRITE
)
async def create_split(body: SplitCreate, session: Session, user: User, today: Today) -> Split:
    return await SplitService(session, user.id).create(body, today)


@router.delete(
    "/splits/{split_id}", status_code=204, operation_id="deleteSplit", dependencies=WRITE
)
async def delete_split(split_id: UUID, session: Session, user: User) -> Response:
    await SplitService(session, user.id).delete(split_id)
    return _no_content()


@router.post(
    "/splits/settle/{person_id}",
    response_model=SplitsOverview,
    operation_id="settleUp",
    dependencies=WRITE,
)
async def settle(person_id: UUID, session: Session, user: User, today: Today) -> SplitsOverview:
    return await SplitService(session, user.id).settle(person_id, today)
