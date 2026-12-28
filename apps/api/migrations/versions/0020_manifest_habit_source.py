"""habits can tick themselves when the day's 3-6-9 is complete (source 'manifest')

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-28
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0020"
down_revision: str | None = "0019"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD = "source in ('manual', 'reading', 'shloka', 'workout', 'journal')"
NEW = "source in ('manual', 'reading', 'shloka', 'workout', 'journal', 'manifest')"


def upgrade() -> None:
    op.drop_constraint("habit_source", "habits", type_="check")
    op.create_check_constraint("habit_source", "habits", NEW)


def downgrade() -> None:
    op.execute("update habits set source = 'manual' where source = 'manifest'")
    op.drop_constraint("habit_source", "habits", type_="check")
    op.create_check_constraint("habit_source", "habits", OLD)
