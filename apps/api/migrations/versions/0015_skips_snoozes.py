"""habit skips (a planned day off) and reminder snoozes

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from migrations.rls import owned_table

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    owned_table(
        "habit_skips",
        sa.Column(
            "habit_id", sa.Uuid(), sa.ForeignKey("habits.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("day", sa.Date(), nullable=False),
        sa.UniqueConstraint("habit_id", "day", name="habit_skip_once"),
    )
    op.create_index("habit_skips_user_day", "habit_skips", ["user_id", "day"])
    owned_table(
        "reminder_snoozes",
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("source", sa.String(20), nullable=False),
        sa.Column("source_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("body", sa.String(500), nullable=False),
        sa.Column("url", sa.String(200), nullable=False),
        sa.Column("fire_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("reminder_snoozes_fire_at", "reminder_snoozes", ["fire_at"])


def downgrade() -> None:
    op.drop_table("reminder_snoozes")
    op.drop_table("habit_skips")
