"""ipos: the shared IPO/GMP feed and each person's applications

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

from migrations.rls import owned_table

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Public market figures, not user data: RLS on with no policy, so only the API reads it.
    op.create_table(
        "ipo_feed",
        sa.Column("id", sa.SmallInteger(), primary_key=True, autoincrement=False),
        sa.Column("ipos", JSONB(), nullable=False),
        sa.Column("failed", JSONB(), nullable=False),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("id = 1", name="ipo_feed_one_row"),
    )
    op.execute("alter table public.ipo_feed enable row level security")
    owned_table(
        "ipo_applications",
        sa.Column("ipo_name", sa.String(120), nullable=False),
        sa.Column("segment", sa.String(10), nullable=False),
        sa.Column("lots", sa.SmallInteger(), nullable=False),
        sa.Column("price", sa.Numeric(12, 2), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("status", sa.String(12), nullable=False, server_default="applied"),
        sa.Column("shares", sa.Integer()),
        sa.Column("open_price", sa.Numeric(12, 2)),
        sa.Column("sold_price", sa.Numeric(12, 2)),
        sa.Column("sold_on", sa.Date()),
        sa.UniqueConstraint("user_id", "ipo_name", name="ipo_applied_once"),
        sa.CheckConstraint(
            "status in ('applied', 'allotted', 'not_allotted', 'sold')", name="ipo_status_known"
        ),
        sa.CheckConstraint("segment in ('SME', 'Mainboard')", name="ipo_segment_known"),
        sa.CheckConstraint("lots > 0", name="ipo_lots_positive"),
    )


def downgrade() -> None:
    op.drop_table("ipo_applications")
    op.drop_table("ipo_feed")
