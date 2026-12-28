"""manifestation: free-written manifestations, and the daily 3-6-9 practice

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY

from migrations.rls import owned_table

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    owned_table(
        "manifestations",
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("manifested_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("length(body) between 1 and 4000", name="manifestation_body"),
    )
    op.create_index("manifestations_user_created", "manifestations", ["user_id", "created_at"])
    lines = ARRAY(sa.String(300))
    owned_table(
        "manifest_days",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("affirmation", sa.String(300), nullable=False, server_default=""),
        sa.Column("morning", lines, nullable=False, server_default="{}"),
        sa.Column("afternoon", lines, nullable=False, server_default="{}"),
        sa.Column("evening", lines, nullable=False, server_default="{}"),
        sa.UniqueConstraint("user_id", "day", name="manifest_day_once"),
        sa.CheckConstraint(
            "cardinality(morning) <= 3 and cardinality(afternoon) <= 6"
            " and cardinality(evening) <= 9",
            name="manifest_day_counts",
        ),
    )


def downgrade() -> None:
    op.drop_table("manifest_days")
    op.drop_table("manifestations")
