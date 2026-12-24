"""focus alarms: a push when a focus session or break ends, even with the phone locked

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from migrations.rls import owned_table

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    owned_table(
        "focus_alarms",
        sa.Column("fire_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("body", sa.String(300), nullable=False),
        sa.UniqueConstraint("user_id", name="focus_alarm_one_per_user"),
    )
    op.create_index("focus_alarms_fire_at", "focus_alarms", ["fire_at"])


def downgrade() -> None:
    op.drop_table("focus_alarms")
