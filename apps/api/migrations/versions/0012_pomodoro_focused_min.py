"""pomodoro: store the minutes actually focused (pauses excluded)

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Nullable: older rows keep their wall-clock minutes (the pause time can't be recovered).
    op.add_column("pomodoro_sessions", sa.Column("focused_min", sa.SmallInteger()))
    op.create_check_constraint(
        "pomodoro_focused_min",
        "pomodoro_sessions",
        "focused_min is null or focused_min between 0 and 240",
    )


def downgrade() -> None:
    op.drop_constraint("pomodoro_focused_min", "pomodoro_sessions", type_="check")
    op.drop_column("pomodoro_sessions", "focused_min")
