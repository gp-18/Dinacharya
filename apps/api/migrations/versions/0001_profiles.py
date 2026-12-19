"""profiles

Revision ID: 0001
Revises:
Create Date: 2026-12-19
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.rls import create_updated_at_trigger, enable_owner_rls

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Shared by every table's updated_at trigger.
    op.execute(
        """
        create or replace function public.set_updated_at() returns trigger
        language plpgsql set search_path = '' as $$
        begin
          new.updated_at = now();
          return new;
        end $$
        """
    )

    op.create_table(
        "profiles",
        sa.Column("id", sa.Uuid(), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("auth.users.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("display_name", sa.String(80), nullable=False),
        sa.Column("city", sa.String(80), nullable=False),
        sa.Column("lat", sa.Float(), nullable=False),
        sa.Column("lng", sa.Float(), nullable=False),
        sa.Column("timezone", sa.String(64), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("week_start", sa.SmallInteger(), nullable=False),
        sa.Column("targets", postgresql.JSONB(), nullable=False),
        sa.Column("pomodoro", postgresql.JSONB(), nullable=False),
        sa.Column("digest_time", sa.Time(), nullable=False),
        sa.Column("telegram_chat_id", sa.BigInteger(), nullable=True),
        sa.Column("apply_target_date", sa.Date(), nullable=False),
        sa.Column("focus_capacity_ratio", sa.Float(), nullable=False),
        sa.Column("best_hours_on", sa.Boolean(), nullable=False),
        sa.Column("theme", sa.String(10), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("week_start in (1, 7)", name="profiles_week_start"),
        sa.CheckConstraint("theme in ('light', 'dark', 'system')", name="profiles_theme"),
        sa.CheckConstraint(
            "focus_capacity_ratio between 0.1 and 1", name="profiles_focus_capacity_ratio"
        ),
    )
    enable_owner_rls("profiles")
    create_updated_at_trigger("profiles")


def downgrade() -> None:
    op.drop_table("profiles")
    op.execute("drop function if exists public.set_updated_at()")
