"""manifestations: my own order

Everything starts at 0, where ties go newest first: the order they had until now. So does a new
one, also when it's written by the API still running while this deploys.

Revision ID: 0026
Revises: 0025
Create Date: 2026-12-31
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0026"
down_revision: str | None = "0025"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "manifestations", sa.Column("position", sa.Integer(), nullable=False, server_default="0")
    )


def downgrade() -> None:
    op.drop_column("manifestations", "position")
