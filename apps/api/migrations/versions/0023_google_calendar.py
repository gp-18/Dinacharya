"""events: an end, a time zone and skipped days; two-way Google Calendar sync

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

from migrations.rls import owned_table

revision: str = "0023"
down_revision: str | None = "0022"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("events", sa.Column("end_date", sa.Date()))
    op.add_column("events", sa.Column("end_time", sa.Time()))
    op.add_column("events", sa.Column("tz", sa.String(64)))
    op.add_column(
        "events", sa.Column("skip_dates", ARRAY(sa.Date()), nullable=False, server_default="{}")
    )
    owned_table(
        "google_links",
        sa.Column("refresh_token", sa.Text(), nullable=False),
        sa.Column("account", sa.String(300), nullable=False),
        sa.Column("sync_token", sa.Text()),
        sa.Column("synced_at", sa.DateTime(timezone=True)),
        sa.Column("signed_out", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("problem", sa.String(300)),
        sa.Column("notice", sa.String(500)),
        sa.UniqueConstraint("user_id", name="google_links_user"),
    )
    owned_table(
        "google_events",
        # Null once the event is deleted here: the deletion still has to reach Google.
        sa.Column("event_id", sa.Uuid(), sa.ForeignKey("events.id", ondelete="SET NULL")),
        sa.Column("google_id", sa.String(1024), nullable=False),
        sa.Column("base", JSONB(), nullable=False),
        sa.Column("seen_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("user_id", "google_id", name="google_events_google_id"),
        sa.UniqueConstraint("event_id", name="google_events_event"),
    )


def downgrade() -> None:
    op.drop_table("google_events")
    op.drop_table("google_links")
    for column in ("skip_dates", "tz", "end_time", "end_date"):
        op.drop_column("events", column)
