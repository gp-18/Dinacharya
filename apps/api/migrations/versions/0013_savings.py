"""savings: the 52-week challenge

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from migrations.rls import owned_table

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    owned_table(
        "savings_challenges",
        sa.Column("title", sa.String(80), nullable=False),
        sa.Column("start_amount", sa.Integer(), nullable=False),
        sa.Column("goal_amount", sa.Integer(), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.CheckConstraint(
            "start_amount > 0 and start_amount % 5 = 0", name="savings_start_amount"
        ),
        sa.CheckConstraint(
            "goal_amount % 5 = 0 and goal_amount >= 52 * start_amount", name="savings_goal_amount"
        ),
        sa.CheckConstraint("extract(isodow from start_date) = 1", name="savings_starts_monday"),
    )
    owned_table(
        "savings_deposits",
        sa.Column(
            "challenge_id",
            sa.Uuid(),
            sa.ForeignKey("savings_challenges.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("week", sa.SmallInteger(), nullable=False),
        sa.Column("saved_on", sa.Date(), nullable=False),
        sa.UniqueConstraint("challenge_id", "week", name="savings_week_once"),
        sa.CheckConstraint("week between 1 and 52", name="savings_week_range"),
    )


def downgrade() -> None:
    op.drop_table("savings_deposits")
    op.drop_table("savings_challenges")
