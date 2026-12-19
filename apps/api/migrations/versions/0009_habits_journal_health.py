"""habits, journal, health

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-19
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

from migrations.rls import owned_table

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    owned_table(
        "habits",
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("color", sa.String(10), nullable=False, server_default="violet"),
        sa.Column("frequency", sa.String(12), nullable=False, server_default="daily"),
        sa.Column("times_per_week", sa.SmallInteger(), nullable=False, server_default="3"),
        sa.Column("weekdays", ARRAY(sa.SmallInteger()), nullable=False, server_default="{}"),
        sa.Column("target_count", sa.SmallInteger(), nullable=False, server_default="1"),
        sa.Column("unit", sa.String(20)),
        sa.Column("remind_at", sa.Time()),
        sa.Column("source", sa.String(8), nullable=False, server_default="manual"),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.CheckConstraint(
            "frequency in ('daily', 'weekdays', 'weekly_count')", name="habit_frequency"
        ),
        sa.CheckConstraint(
            "source in ('manual', 'reading', 'shloka', 'workout', 'journal')", name="habit_source"
        ),
        sa.CheckConstraint("target_count between 1 and 100", name="habit_target"),
        sa.CheckConstraint("times_per_week between 1 and 7", name="habit_times"),
    )
    op.create_index("habits_user", "habits", ["user_id", "sort_order"])
    owned_table(
        "habit_logs",
        sa.Column(
            "habit_id", sa.Uuid(), sa.ForeignKey("habits.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("log_date", sa.Date(), nullable=False),
        sa.Column("count", sa.SmallInteger(), nullable=False, server_default="1"),
        sa.UniqueConstraint("habit_id", "log_date", name="habit_log_once"),
        sa.CheckConstraint("count > 0", name="habit_log_count"),
    )
    op.create_index("habit_logs_user_date", "habit_logs", ["user_id", "log_date"])
    owned_table(
        "habit_freezes",
        sa.Column(
            "habit_id", sa.Uuid(), sa.ForeignKey("habits.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("day", sa.Date(), nullable=False),
        sa.UniqueConstraint("habit_id", "day", name="habit_freeze_once"),
    )
    op.create_index("habit_freezes_user_day", "habit_freezes", ["user_id", "day"])

    owned_table(
        "journal_entries",
        sa.Column("entry_date", sa.Date(), nullable=False),
        sa.Column("mood", sa.SmallInteger()),
        sa.Column("good", sa.Text(), nullable=False, server_default=""),
        sa.Column("bad", sa.Text(), nullable=False, server_default=""),
        sa.Column("improved", sa.Text(), nullable=False, server_default=""),
        sa.Column("thankful", sa.Text(), nullable=False, server_default=""),
        sa.Column("future_note", sa.Text(), nullable=False, server_default=""),
        sa.UniqueConstraint("user_id", "entry_date", name="journal_one_per_day"),
        sa.CheckConstraint("mood between 1 and 5", name="journal_mood"),
    )

    owned_table(
        "daily_logs",
        sa.Column("log_date", sa.Date(), nullable=False),
        sa.Column("water", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("steps", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("sleep_hours", sa.Numeric(3, 1)),
        sa.Column("energy", sa.SmallInteger()),
        sa.UniqueConstraint("user_id", "log_date", name="daily_log_once"),
        sa.CheckConstraint("water >= 0 and steps >= 0", name="daily_log_positive"),
    )
    owned_table(
        "workouts",
        sa.Column("workout_date", sa.Date(), nullable=False),
        sa.Column("title", sa.String(80), nullable=False, server_default="Workout"),
        sa.Column("exercises", JSONB(), nullable=False, server_default="[]"),
        sa.Column("done_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("user_id", "workout_date", name="workout_once"),
    )
    owned_table(
        "self_care_items",
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0"),
    )
    owned_table(
        "self_care_logs",
        sa.Column(
            "item_id",
            sa.Uuid(),
            sa.ForeignKey("self_care_items.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("log_date", sa.Date(), nullable=False),
        sa.UniqueConstraint("item_id", "log_date", name="self_care_once"),
    )
    op.create_index("self_care_logs_user_date", "self_care_logs", ["user_id", "log_date"])
    owned_table(
        "meal_plans",
        sa.Column("week_start", sa.Date(), nullable=False),
        sa.Column("day", sa.SmallInteger(), nullable=False),
        sa.Column("meal", sa.String(9), nullable=False),
        sa.Column("dish", sa.String(120), nullable=False),
        sa.Column("ingredients", ARRAY(sa.String(60)), nullable=False, server_default="{}"),
        sa.UniqueConstraint("user_id", "week_start", "day", "meal", name="meal_slot"),
        sa.CheckConstraint("day between 1 and 7", name="meal_day"),
        sa.CheckConstraint("meal in ('breakfast', 'lunch', 'dinner')", name="meal_kind"),
    )


def downgrade() -> None:
    for table in (
        "meal_plans",
        "self_care_logs",
        "self_care_items",
        "workouts",
        "daily_logs",
        "journal_entries",
        "habit_freezes",
        "habit_logs",
        "habits",
    ):
        op.drop_table(table)
