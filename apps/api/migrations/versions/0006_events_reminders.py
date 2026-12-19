"""events, push subscriptions, notification log, telegram

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-19
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY

from migrations.rls import owned_table

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    owned_table(
        "events",
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("kind", sa.String(11), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("time", sa.Time()),
        sa.Column("rrule", sa.String(200)),
        sa.Column("remind_offsets", ARRAY(sa.Integer()), nullable=False, server_default="{}"),
        sa.Column("note", sa.String(1000), nullable=False, server_default=""),
        sa.Column("gift_year", sa.SmallInteger()),
        sa.CheckConstraint(
            "kind in ('event', 'birthday', 'anniversary', 'reminder')", name="event_kind"
        ),
    )
    op.create_index("events_user_date", "events", ["user_id", "start_date"])

    owned_table(
        "push_subscriptions",
        sa.Column("endpoint", sa.Text(), nullable=False, unique=True),
        sa.Column("p256dh", sa.String(200), nullable=False),
        sa.Column("auth", sa.String(100), nullable=False),
        sa.Column("user_agent", sa.String(300), nullable=False, server_default=""),
    )

    owned_table(
        "notification_log",
        sa.Column("source", sa.String(20), nullable=False),
        sa.Column("source_id", sa.Uuid(), nullable=False),
        sa.Column("occurrence", sa.DateTime(timezone=True), nullable=False),
        sa.Column("offset_min", sa.Integer(), nullable=False),
        sa.Column("channels", sa.String(40), nullable=False, server_default=""),
        sa.UniqueConstraint(
            "source", "source_id", "occurrence", "offset_min", name="notification_once"
        ),
    )

    owned_table(
        "telegram_link_codes",
        sa.Column("code", sa.String(12), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )

    # Not user data: RLS on with no policy, so only the API (table owner) sees it.
    op.create_table(
        "telegram_updates",
        sa.Column("update_id", sa.BigInteger(), primary_key=True, autoincrement=False),
        sa.Column(
            "received_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.execute("alter table public.telegram_updates enable row level security")
    op.create_unique_constraint("profiles_telegram_chat", "profiles", ["telegram_chat_id"])


def downgrade() -> None:
    op.drop_constraint("profiles_telegram_chat", "profiles")
    for table in (
        "telegram_updates",
        "telegram_link_codes",
        "notification_log",
        "push_subscriptions",
        "events",
    ):
        op.drop_table(table)
