"""Accounts, categories, balances and categorise rules."""

from collections.abc import Iterable
from datetime import date
from decimal import Decimal
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import case, func, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import Owned
from app.core.errors import invalid
from app.money import maths
from app.money.models import AccountRow, CategoryRow, RuleRow, TransactionRow
from app.money.schemas import (
    Account,
    AccountCreate,
    AccountMonth,
    AccountUpdate,
    Category,
    CategoryCreate,
    CategoryUpdate,
    Rule,
    RuleCreate,
)

DEFAULT_EXPENSE = [
    "Food",
    "Groceries",
    "Transport",
    "Bills",
    "Rent",
    "Shopping",
    "Health",
    "Self-care",
    "Gifts",
    "Other",
]
DEFAULT_INCOME = ["Salary", "Freelance", "Interest", "Refund", "Gift received"]


class Ledger:
    def __init__(self, session: AsyncSession, user_id: UUID) -> None:
        self.session = session
        self.user_id = user_id
        self.accounts = Owned(session, user_id, AccountRow, "Account")
        self.categories = Owned(session, user_id, CategoryRow, "Category")
        self.rules = Owned(session, user_id, RuleRow, "Rule")

    # ---------- accounts ----------

    async def balances(self, ids: Iterable[UUID] | None = None) -> dict[UUID, tuple[Decimal, int]]:
        """Per account: (income - expenses - transfers out + transfers in, entries)."""
        t = TransactionRow
        out_signed = case((t.kind == "income", t.amount), else_=-t.amount)
        rows = await self.session.execute(
            select(t.account_id, func.sum(out_signed), func.count())
            .where(t.user_id == self.user_id)
            .group_by(t.account_id)
        )
        moves: dict[UUID, tuple[Decimal, int]] = {a: (Decimal(s or 0), n) for a, s, n in rows}
        incoming = await self.session.execute(
            select(t.to_account_id, func.sum(t.amount), func.count())
            .where(t.user_id == self.user_id, t.kind == "transfer")
            .group_by(t.to_account_id)
        )
        for account_id, total, n in incoming:
            if account_id is None:
                continue
            have, count = moves.get(account_id, (Decimal(0), 0))
            moves[account_id] = (have + Decimal(total or 0), count + n)
        if ids is not None:
            wanted = set(ids)
            return {k: v for k, v in moves.items() if k in wanted}
        return moves

    async def month_balances(self, month: date, today: date, tz: ZoneInfo) -> list[AccountMonth]:
        """What each account brought into `month`, what moved, and what it closed with."""
        start, end = maths.month_start(month), maths.month_end(month)
        t = TransactionRow
        signed = case((t.kind == "income", t.amount), else_=-t.amount)
        moves = union_all(
            select(t.account_id.label("account_id"), t.date.label("day"), signed.label("amount"))
            .select_from(t)
            .where(t.user_id == self.user_id),
            select(t.to_account_id, t.date, t.amount).where(
                t.user_id == self.user_id, t.kind == "transfer"
            ),
        ).subquery()
        day, amount = moves.c.day, moves.c.amount
        in_month = day.between(start, end)
        rows = await self.session.execute(
            select(
                moves.c.account_id,
                func.min(day),
                func.sum(amount).filter(day < start),
                func.sum(amount).filter(in_month, amount > 0),
                func.sum(amount).filter(in_month, amount < 0),
            ).group_by(moves.c.account_id)
        )
        by_account = {account_id: rest for account_id, *rest in rows}
        out = []
        for row in await self.accounts.all(
            AccountRow.archived.is_(False), order_by=[AccountRow.sort_order]
        ):
            first_entry, before, money_in, money_out = by_account.get(row.id, (None,) * 4)
            first = min(row.created_at.astimezone(tz).date(), today, first_entry or today)
            tracked = maths.month_start(first) <= start
            brought = row.opening_balance + (before or 0) if tracked else Decimal(0)
            money_in, money_out = Decimal(money_in or 0), -Decimal(money_out or 0)
            out.append(
                AccountMonth(
                    account_id=row.id,
                    first_month=maths.month_start(first),
                    brought_forward=brought,
                    money_in=money_in,
                    money_out=money_out,
                    closing=brought + money_in - money_out,
                )
            )
        return out

    async def list_accounts(self) -> list[Account]:
        rows = await self.accounts.all(order_by=[AccountRow.sort_order])
        moves = await self.balances()
        return [self._account(r, *moves.get(r.id, (Decimal(0), 0))) for r in rows]

    async def account(self, account_id: UUID) -> Account:
        row = await self.accounts.get(account_id)
        return self._account(row, *(await self.balances([row.id])).get(row.id, (Decimal(0), 0)))

    async def create_account(self, data: AccountCreate) -> Account:
        count = len(await self.accounts.all())
        row = await self.accounts.add(**data.model_dump(), sort_order=count)
        return self._account(row, Decimal(0), 0)

    async def update_account(self, account_id: UUID, data: AccountUpdate) -> Account:
        await self.accounts.patch(
            account_id,
            data.model_dump(exclude_unset=True),
            {"name", "kind", "opening_balance", "archived", "sort_order"},
        )
        return await self.account(account_id)

    async def delete_account(self, account_id: UUID) -> None:
        if (await self.balances([account_id])).get(account_id, (0, 0))[1]:
            raise invalid(
                "This account has entries. Archive it instead, or delete its entries first."
            )
        await self.accounts.delete(account_id)

    async def check_account(self, account_id: UUID | None) -> None:
        if account_id is not None:
            await self.accounts.get(account_id)

    @staticmethod
    def _account(row: AccountRow, moved: Decimal, entries: int) -> Account:
        return Account(
            id=row.id,
            name=row.name,
            kind=row.kind,
            opening_balance=row.opening_balance,
            due_day=row.due_day,
            archived=row.archived,
            sort_order=row.sort_order,
            balance=row.opening_balance + moved,
            entries=entries,
        )

    # ---------- categories ----------

    async def ensure_defaults(self) -> None:
        """A new user starts with the usual categories; they can rename or archive them."""
        has = await self.session.scalar(
            select(func.count()).where(CategoryRow.user_id == self.user_id)
        )
        if has:
            return
        for kind, names in (("expense", DEFAULT_EXPENSE), ("income", DEFAULT_INCOME)):
            for i, name in enumerate(names):
                self.session.add(
                    CategoryRow(user_id=self.user_id, name=name, kind=kind, sort_order=i)
                )
        await self.session.flush()

    async def list_categories(self) -> list[Category]:
        await self.ensure_defaults()
        rows = await self.categories.all(order_by=[CategoryRow.kind, CategoryRow.sort_order])
        return [Category.model_validate(r, from_attributes=True) for r in rows]

    async def create_category(self, data: CategoryCreate) -> Category:
        if data.parent_id:
            parent = await self.categories.get(data.parent_id)
            if parent.kind != data.kind or parent.parent_id is not None:
                raise invalid("A sub-category goes under a top-level category of the same kind")
        await self._unique_name(data.name, data.kind)
        count = len(await self.categories.all(CategoryRow.kind == data.kind))
        row = await self.categories.add(**data.model_dump(), sort_order=count)
        return Category.model_validate(row, from_attributes=True)

    async def update_category(self, category_id: UUID, data: CategoryUpdate) -> Category:
        changes = data.model_dump(exclude_unset=True)
        row = await self.categories.get(category_id)
        if "name" in changes and changes["name"] and changes["name"].lower() != row.name.lower():
            await self._unique_name(changes["name"], row.kind)
        if changes.get("parent_id"):
            if changes["parent_id"] == category_id:
                raise invalid("A category can't be its own parent")
            parent = await self.categories.get(changes["parent_id"])
            if parent.kind != row.kind or parent.parent_id is not None:
                raise invalid("A sub-category goes under a top-level category of the same kind")
        row = await self.categories.patch(category_id, changes, {"name", "archived", "sort_order"})
        return Category.model_validate(row, from_attributes=True)

    async def reorder_categories(self, ids: list[UUID]) -> list[Category]:
        """The given ids first, in that order; the rest keep their order after them."""
        rows = await self.categories.all(order_by=[CategoryRow.sort_order])
        rank = {category_id: i for i, category_id in enumerate(ids)}
        rows.sort(key=lambda r: (rank.get(r.id, len(rank)), r.sort_order))
        counters: dict[str, int] = {}
        for row in rows:
            row.sort_order = counters.get(row.kind, 0)
            counters[row.kind] = row.sort_order + 1
        await self.session.flush()
        return await self.list_categories()

    async def delete_category(self, category_id: UUID) -> None:
        """Entries keep their amount and lose the category."""
        await self.categories.delete(category_id)

    async def category_by_name(
        self, name: str, kind: str, create: bool = False
    ) -> CategoryRow | None:
        row = await self.session.scalar(
            select(CategoryRow).where(
                CategoryRow.user_id == self.user_id,
                CategoryRow.kind == kind,
                func.lower(CategoryRow.name) == name.strip().lower(),
            )
        )
        if row is None and create and name.strip():
            row = await self.categories.add(name=name.strip()[:40], kind=kind, sort_order=99)
        return row

    async def check_category(self, category_id: UUID | None, kind: str) -> None:
        if category_id is None:
            return
        row = await self.categories.get(category_id)
        if row.kind != kind:
            raise invalid(f"That is an {row.kind} category")

    async def _unique_name(self, name: str, kind: str) -> None:
        if await self.category_by_name(name, kind):
            raise invalid(f"You already have a category called {name}")

    # ---------- rules ----------

    async def list_rules(self) -> list[Rule]:
        rows = await self.session.execute(
            select(RuleRow, CategoryRow.name)
            .join(CategoryRow, CategoryRow.id == RuleRow.category_id)
            .where(RuleRow.user_id == self.user_id)
            .order_by(RuleRow.match_text)
        )
        return [
            Rule(id=r.id, match_text=r.match_text, category_id=r.category_id, category=name)
            for r, name in rows
        ]

    async def create_rule(self, data: RuleCreate) -> Rule:
        category = await self.categories.get(data.category_id)
        row = await self.rules.add(
            match_text=data.match_text.strip().upper(), category_id=category.id
        )
        return Rule(
            id=row.id, match_text=row.match_text, category_id=category.id, category=category.name
        )

    async def classify(self, text: str, kind: str = "expense") -> UUID | None:
        """The category for a merchant or description: a rule first ("SWIGGY" -> Food),
        then a category whose name appears in the text."""
        upper = text.upper()
        rules = await self.session.execute(
            select(RuleRow.match_text, RuleRow.category_id, CategoryRow.kind)
            .join(CategoryRow, CategoryRow.id == RuleRow.category_id)
            .where(RuleRow.user_id == self.user_id)
        )
        # Longer matches are more specific.
        for match, category_id, category_kind in sorted(rules, key=lambda r: -len(r[0])):
            if category_kind == kind and match in upper:
                return category_id
        words = set(upper.replace(",", " ").split())
        for category in await self.categories.all(
            CategoryRow.kind == kind, CategoryRow.archived.is_(False)
        ):
            if category.name.upper() in words:
                return category.id
        return None
