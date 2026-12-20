"""plan my day, weekly planning, don't miss twice

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-20
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY

from migrations.rls import owned_table

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    owned_table(
        "day_plans",
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("top_three", ARRAY(sa.Uuid()), nullable=False, server_default="{}"),
        sa.Column("planned_minutes", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("capacity_minutes", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("planned_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "date", name="day_plan_once"),
    )
    owned_table(
        "weekly_plans",
        sa.Column("week_start", sa.Date(), nullable=False),
        sa.Column("lesson", sa.Text(), nullable=False, server_default=""),
        sa.Column("days_off", ARRAY(sa.SmallInteger()), nullable=False, server_default="{}"),
        sa.Column("locked_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("user_id", "week_start", name="weekly_plan_once"),
    )
    # One smaller version per missed to-do, so making today's list stays idempotent.
    op.create_index(
        "todos_smaller_once",
        "todos",
        ["smaller_version_of"],
        unique=True,
        postgresql_where=sa.text("smaller_version_of is not null"),
    )


def downgrade() -> None:
    op.drop_index("todos_smaller_once", "todos")
    op.drop_table("weekly_plans")
    op.drop_table("day_plans")
