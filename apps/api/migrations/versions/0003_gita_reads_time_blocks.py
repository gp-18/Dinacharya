"""gita reads, time blocks

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-19
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from migrations.rls import owned_table

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ["time_blocks", "gita_reads"]


def upgrade() -> None:
    owned_table(
        "gita_reads",
        sa.Column("read_on", sa.Date(), nullable=False),
        sa.Column("chapter", sa.SmallInteger(), nullable=False),
        sa.Column("verse", sa.SmallInteger(), nullable=False),
        sa.UniqueConstraint("user_id", "read_on", name="gita_reads_once_a_day"),
    )
    owned_table(
        "time_blocks",
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=False),
        sa.Column("end_time", sa.Time(), nullable=False),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("todo_id", sa.Uuid(), sa.ForeignKey("todos.id", ondelete="SET NULL")),
        sa.CheckConstraint("end_time > start_time", name="time_blocks_order"),
        sa.CheckConstraint(
            "kind in ('focus', 'family', 'errands', 'health', 'reading', 'other')",
            name="time_blocks_kind",
        ),
    )
    op.create_index("time_blocks_day", "time_blocks", ["user_id", "date"])


def downgrade() -> None:
    for table in TABLES:
        op.drop_table(table)
