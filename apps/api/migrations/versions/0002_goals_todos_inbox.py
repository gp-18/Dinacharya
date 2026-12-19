"""goals, goal targets/steps/logs, todos, inbox items

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-19
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.rls import owned_table

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ["inbox_items", "goal_logs", "todos", "goal_steps", "goal_targets", "goals"]


def _fk(table: str, ondelete: str) -> sa.ForeignKey:
    return sa.ForeignKey(f"{table}.id", ondelete=ondelete)


def upgrade() -> None:
    owned_table(
        "goals",
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("period", sa.String(5), nullable=False),
        sa.Column("period_start", sa.Date(), nullable=False),
        sa.Column("parent_id", sa.Uuid(), _fk("goals", "SET NULL")),
        sa.Column("progress_mode", sa.String(6), nullable=False),
        sa.Column("target_value", sa.Numeric(12, 2)),
        sa.Column("unit", sa.String(30)),
        sa.Column("manual_progress", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(7), nullable=False, server_default="active"),
        sa.Column("color", sa.String(30)),
        sa.CheckConstraint("period in ('month', 'week', 'day')", name="goals_period"),
        sa.CheckConstraint("progress_mode in ('manual', 'tasks', 'target')", name="goals_mode"),
        sa.CheckConstraint("status in ('active', 'done', 'dropped')", name="goals_status"),
        sa.CheckConstraint("manual_progress between 0 and 100", name="goals_manual_progress"),
        sa.CheckConstraint(
            "progress_mode <> 'target' or target_value > 0", name="goals_target_value"
        ),
    )
    op.create_index("goals_user_period", "goals", ["user_id", "period", "period_start"])

    owned_table(
        "goal_targets",
        sa.Column("goal_id", sa.Uuid(), _fk("goals", "CASCADE"), nullable=False),
        sa.Column("level", sa.String(4), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("target_value", sa.Numeric(12, 2), nullable=False),
        sa.CheckConstraint("level in ('week', 'day')", name="goal_targets_level"),
        sa.UniqueConstraint("goal_id", "level", "date", name="goal_targets_unique"),
    )
    op.create_index("goal_targets_user_date", "goal_targets", ["user_id", "date"])

    owned_table(
        "goal_steps",
        sa.Column("goal_id", sa.Uuid(), _fk("goals", "CASCADE"), nullable=False),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("planned_date", sa.Date()),
        sa.Column("done_at", sa.DateTime(timezone=True)),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index("goal_steps_goal", "goal_steps", ["goal_id"])

    owned_table(
        "todos",
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("time", sa.Time()),
        sa.Column("source", sa.String(4), nullable=False),
        sa.Column("goal_id", sa.Uuid(), _fk("goals", "SET NULL")),
        sa.Column("goal_target_id", sa.Uuid(), _fk("goal_targets", "SET NULL")),
        sa.Column("goal_step_id", sa.Uuid(), _fk("goal_steps", "SET NULL")),
        sa.Column("est_minutes", sa.SmallInteger()),
        sa.Column("actual_minutes", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("priority", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("tags", postgresql.ARRAY(sa.String(40)), nullable=False, server_default="{}"),
        sa.Column("pinned", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("pomodoros_planned", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("smaller_version_of", sa.Uuid(), _fk("todos", "SET NULL")),
        sa.Column("done_at", sa.DateTime(timezone=True)),
        sa.Column("dismissed_at", sa.DateTime(timezone=True)),
        sa.Column("moved_from_date", sa.Date()),
        sa.CheckConstraint("source in ('goal', 'own')", name="todos_source"),
        sa.CheckConstraint("priority between 0 and 3", name="todos_priority"),
    )
    op.create_index("todos_user_date", "todos", ["user_id", "date"])
    # Goal-derived to-dos are created at most once per target, step or day goal,
    # so generating them again (and again) is a no-op.
    op.create_index(
        "todos_goal_target_once",
        "todos",
        ["goal_target_id"],
        unique=True,
        postgresql_where=sa.text("goal_target_id is not null"),
    )
    op.create_index(
        "todos_goal_step_once",
        "todos",
        ["goal_step_id"],
        unique=True,
        postgresql_where=sa.text("goal_step_id is not null"),
    )
    op.create_index(
        "todos_day_goal_once",
        "todos",
        ["goal_id", "date"],
        unique=True,
        postgresql_where=sa.text(
            "source = 'goal' and goal_target_id is null and goal_step_id is null"
        ),
    )

    owned_table(
        "goal_logs",
        sa.Column("goal_id", sa.Uuid(), _fk("goals", "CASCADE"), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("value", sa.Numeric(12, 2), nullable=False),
        sa.Column("source", sa.String(12), nullable=False),
        sa.Column("todo_id", sa.Uuid(), _fk("todos", "CASCADE"), unique=True),
        sa.CheckConstraint(
            "source in ('manual', 'pomodoro', 'task', 'prep', 'transaction', 'reading')",
            name="goal_logs_source",
        ),
    )
    op.create_index("goal_logs_goal", "goal_logs", ["goal_id", "date"])

    owned_table(
        "inbox_items",
        sa.Column("text", sa.String(1000), nullable=False),
        sa.Column("source", sa.String(10), nullable=False),
        sa.Column(
            "captured_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("sorted_to", sa.String(7)),
        sa.Column("sorted_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "source in ('typed', 'quick_add', 'telegram', 'focus_note')", name="inbox_source"
        ),
        sa.CheckConstraint(
            "sorted_to in ('today', 'day', 'note', 'expense', 'deleted')", name="inbox_sorted_to"
        ),
    )
    op.create_index(
        "inbox_unsorted",
        "inbox_items",
        ["user_id", "captured_at"],
        postgresql_where=sa.text("sorted_to is null"),
    )


def downgrade() -> None:
    for table in TABLES:
        op.drop_table(table)
