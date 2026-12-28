"""routines: habits grouped into one checklist with one reminder

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from migrations.rls import owned_table

revision: str = "0022"
down_revision: str | None = "0021"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    owned_table(
        "routines",
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("remind_at", sa.Time()),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0"),
    )
    op.create_index("routines_user", "routines", ["user_id"])
    op.add_column(
        "habits",
        sa.Column("routine_id", sa.Uuid(), sa.ForeignKey("routines.id", ondelete="SET NULL")),
    )
    op.add_column(
        "habits",
        sa.Column("routine_order", sa.SmallInteger(), nullable=False, server_default="0"),
    )
    op.create_index("habits_routine", "habits", ["routine_id"])


def downgrade() -> None:
    op.drop_index("habits_routine", "habits")
    op.drop_column("habits", "routine_order")
    op.drop_column("habits", "routine_id")
    op.drop_table("routines")
