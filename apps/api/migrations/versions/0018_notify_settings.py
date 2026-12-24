"""notification settings (which kinds to send, quiet hours, hold during focus) and whether a
focus alarm is for a focus session or a break

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Empty means "the defaults" (ProfileSettings.notify fills them in).
    op.add_column(
        "profiles",
        sa.Column("notify", JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
    )
    op.add_column(
        "focus_alarms",
        sa.Column("kind", sa.String(5), nullable=False, server_default="focus"),
    )
    op.create_check_constraint("focus_alarm_kind", "focus_alarms", "kind in ('focus', 'break')")


def downgrade() -> None:
    op.drop_column("focus_alarms", "kind")
    op.drop_column("profiles", "notify")
