"""money: accounts, categories, entries, rules, bills, budgets, jars, people, splits

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-19
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY

from migrations.rls import owned_table

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

MONEY = sa.Numeric(12, 2)


def _fk(table: str, ondelete: str) -> sa.ForeignKey:
    return sa.ForeignKey(f"{table}.id", ondelete=ondelete)


def upgrade() -> None:
    owned_table(
        "accounts",
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("kind", sa.String(6), nullable=False, server_default="bank"),
        sa.Column("opening_balance", MONEY, nullable=False, server_default="0"),
        sa.Column("due_day", sa.SmallInteger()),
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.CheckConstraint("kind in ('bank', 'cash', 'card', 'wallet')", name="account_kind"),
        sa.CheckConstraint("due_day between 1 and 31", name="account_due_day"),
    )
    owned_table(
        "categories",
        sa.Column("name", sa.String(40), nullable=False),
        sa.Column("kind", sa.String(7), nullable=False),
        sa.Column("parent_id", sa.Uuid(), _fk("categories", "SET NULL")),
        sa.Column("color", sa.String(10)),
        sa.Column("monthly_limit", MONEY),
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.CheckConstraint("kind in ('expense', 'income')", name="category_kind"),
        sa.CheckConstraint("monthly_limit > 0", name="category_limit"),
    )
    op.create_index("categories_user_kind", "categories", ["user_id", "kind"])
    owned_table(
        "bills",
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("amount", MONEY, nullable=False),
        sa.Column("account_id", sa.Uuid(), _fk("accounts", "SET NULL")),
        sa.Column("category_id", sa.Uuid(), _fk("categories", "SET NULL")),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("rrule", sa.String(200)),
        sa.Column("autopay", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("remind_offsets", ARRAY(sa.SmallInteger()), nullable=False, server_default="{}"),
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.CheckConstraint("amount > 0", name="bill_amount"),
    )
    owned_table(
        "transactions",
        sa.Column("kind", sa.String(8), nullable=False),
        sa.Column("account_id", sa.Uuid(), _fk("accounts", "CASCADE"), nullable=False),
        sa.Column("to_account_id", sa.Uuid(), _fk("accounts", "CASCADE")),
        sa.Column("amount", MONEY, nullable=False),
        sa.Column("category_id", sa.Uuid(), _fk("categories", "SET NULL")),
        sa.Column("merchant", sa.String(120), nullable=False, server_default=""),
        sa.Column("note", sa.String(300), nullable=False, server_default=""),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("time", sa.Time()),
        sa.Column("bill_id", sa.Uuid(), _fk("bills", "SET NULL")),
        sa.Column("receipt_path", sa.String(300)),
        sa.Column("import_hash", sa.String(64)),
        sa.CheckConstraint("kind in ('expense', 'income', 'transfer')", name="transaction_kind"),
        sa.CheckConstraint("amount > 0", name="transaction_amount"),
        sa.CheckConstraint(
            "(kind = 'transfer') = (to_account_id is not null)"
            " and to_account_id is distinct from account_id",
            name="transaction_transfer",
        ),
        sa.UniqueConstraint("user_id", "import_hash", name="transactions_import_hash"),
    )
    op.create_index("transactions_user_date", "transactions", ["user_id", "date"])
    op.create_index("transactions_account", "transactions", ["account_id"])
    op.create_index("transactions_to_account", "transactions", ["to_account_id"])
    owned_table(
        "categorize_rules",
        sa.Column("match_text", sa.String(60), nullable=False),
        sa.Column("category_id", sa.Uuid(), _fk("categories", "CASCADE"), nullable=False),
    )
    owned_table(
        "bill_payments",
        sa.Column("bill_id", sa.Uuid(), _fk("bills", "CASCADE"), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("transaction_id", sa.Uuid(), _fk("transactions", "CASCADE")),
        sa.UniqueConstraint("bill_id", "due_date", name="bill_paid_once"),
    )
    owned_table(
        "budgets",
        sa.Column("month", sa.Date(), nullable=False),
        sa.Column("amount", MONEY, nullable=False),
        sa.CheckConstraint("amount >= 0", name="budget_amount"),
        sa.CheckConstraint("extract(day from month) = 1", name="budget_first_day"),
        sa.UniqueConstraint("user_id", "month", name="budget_month"),
    )
    owned_table(
        "savings_jars",
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("target", MONEY, nullable=False),
        sa.Column("goal_id", sa.Uuid(), _fk("goals", "SET NULL")),
        sa.Column("trip_id", sa.Uuid(), _fk("trips", "SET NULL")),
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.CheckConstraint("target > 0", name="jar_target"),
    )
    owned_table(
        "jar_moves",
        sa.Column("jar_id", sa.Uuid(), _fk("savings_jars", "CASCADE"), nullable=False),
        sa.Column("amount", MONEY, nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("note", sa.String(200), nullable=False, server_default=""),
        sa.CheckConstraint("amount <> 0", name="jar_move_amount"),
    )
    owned_table("people", sa.Column("name", sa.String(80), nullable=False))
    op.create_index("people_user_name", "people", ["user_id", sa.text("lower(name)")], unique=True)
    owned_table(
        "splits",
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("transaction_id", sa.Uuid(), _fk("transactions", "SET NULL")),
    )
    owned_table(
        "split_shares",
        sa.Column("split_id", sa.Uuid(), _fk("splits", "CASCADE"), nullable=False),
        sa.Column("person_id", sa.Uuid(), _fk("people", "CASCADE"), nullable=False),
        sa.Column("amount", MONEY, nullable=False),
        sa.Column("owed_by", sa.String(4), nullable=False, server_default="them"),
        sa.Column("settled_on", sa.Date()),
        sa.CheckConstraint("amount > 0", name="share_amount"),
        sa.CheckConstraint("owed_by in ('them', 'me')", name="share_owed_by"),
    )


def downgrade() -> None:
    for table in (
        "split_shares",
        "splits",
        "people",
        "jar_moves",
        "savings_jars",
        "budgets",
        "bill_payments",
        "categorize_rules",
        "transactions",
        "bills",
        "categories",
        "accounts",
    ):
        op.drop_table(table)
