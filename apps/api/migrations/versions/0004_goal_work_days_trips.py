"""goal work days, trips

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-19
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

from migrations.rls import owned_table

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "goals",
        sa.Column(
            "work_days",
            ARRAY(sa.SmallInteger()),
            nullable=False,
            server_default="{0,1,2,3,4,5,6}",
        ),
    )
    owned_table(
        "trips",
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("note", sa.String(300)),
        sa.Column("start_date", sa.Date()),
        sa.Column("end_date", sa.Date()),
        sa.Column("scene", sa.String(10), nullable=False, server_default="hills"),
        sa.Column("budget", sa.Numeric(12, 2)),
        sa.Column("booking", sa.String(30)),
        sa.Column("packing", JSONB(), nullable=False, server_default="[]"),
        sa.CheckConstraint(
            "end_date is null or start_date is null or end_date >= start_date", name="trips_dates"
        ),
        sa.CheckConstraint(
            "scene in ('hills', 'beach', 'city', 'desert', 'lake', 'snow')", name="trips_scene"
        ),
    )
    op.create_index("trips_start", "trips", ["user_id", "start_date"])


def downgrade() -> None:
    op.drop_table("trips")
    op.drop_column("goals", "work_days")
