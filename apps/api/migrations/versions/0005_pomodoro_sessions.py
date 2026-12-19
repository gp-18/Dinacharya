"""pomodoro sessions

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-19
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

from migrations.rls import owned_table

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    owned_table(
        "pomodoro_sessions",
        sa.Column("todo_id", sa.Uuid(), sa.ForeignKey("todos.id", ondelete="SET NULL")),
        sa.Column("goal_id", sa.Uuid(), sa.ForeignKey("goals.id", ondelete="SET NULL")),
        sa.Column("kind", sa.String(5), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("planned_min", sa.SmallInteger(), nullable=False),
        sa.Column("completed", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("steps", JSONB(), nullable=False, server_default="[]"),
        sa.Column("sound", sa.String(10)),
        sa.CheckConstraint("kind in ('focus', 'short', 'long')", name="pomodoro_kind"),
        sa.CheckConstraint("ended_at > started_at", name="pomodoro_order"),
    )
    op.create_index("pomodoro_started", "pomodoro_sessions", ["user_id", "started_at"])


def downgrade() -> None:
    op.drop_table("pomodoro_sessions")
