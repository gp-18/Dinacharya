"""when each scheduled job last ran, so the app can say when reminders have stopped

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0021"
down_revision: str | None = "0020"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "cron_runs",
        sa.Column("name", sa.String(20), primary_key=True),
        sa.Column("ran_at", sa.DateTime(timezone=True), nullable=False),
    )
    # No policy: only the API (the table owner) reads or writes it.
    op.execute("alter table public.cron_runs enable row level security")


def downgrade() -> None:
    op.drop_table("cron_runs")
