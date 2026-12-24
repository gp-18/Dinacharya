"""gentle rescheduling and sharing: count how often a to-do was put off; Inbox items can
come from Android's share menu

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "todos",
        sa.Column("times_moved", sa.SmallInteger(), nullable=False, server_default="0"),
    )
    # Earlier moves weren't counted: one that was moved counts once.
    op.execute("update todos set times_moved = 1 where moved_from_date is not null")
    op.drop_constraint("inbox_source", "inbox_items", type_="check")
    op.create_check_constraint(
        "inbox_source",
        "inbox_items",
        "source in ('typed', 'quick_add', 'telegram', 'focus_note', 'shared')",
    )


def downgrade() -> None:
    op.execute("update inbox_items set source = 'typed' where source = 'shared'")
    op.drop_constraint("inbox_source", "inbox_items", type_="check")
    op.create_check_constraint(
        "inbox_source",
        "inbox_items",
        "source in ('typed', 'quick_add', 'telegram', 'focus_note')",
    )
    op.drop_column("todos", "times_moved")
