"""meals and savings: weeks run Sunday to Saturday, like the goals' (0024)

A planned meal keeps its date: Sunday's now opens the next week instead of closing the last
one. Savings weeks start (and are due) a day earlier, and so does the rule on which weekday
they start. `profiles.week_start` is no longer read: every week starts on Sunday. The column
stays, with a default, so the API still running while this deploys keeps working.

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0025"
down_revision: str | None = "0024"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


RULE = "savings_starts_{day}"


def savings_start(old: str, new: str, shift: int, isodow: int) -> None:
    """Move every challenge's first day, and the rule on which weekday that is."""
    op.drop_constraint(RULE.format(day=old), "savings_challenges", type_="check")
    op.execute(
        sa.text("UPDATE savings_challenges SET start_date = start_date + :shift").bindparams(
            sa.bindparam("shift", shift, sa.Integer)
        )
    )
    op.create_check_constraint(
        RULE.format(day=new), "savings_challenges", f"extract(isodow from start_date) = {isodow}"
    )


def upgrade() -> None:
    op.execute(
        "UPDATE meal_plans SET week_start = week_start + CASE WHEN day = 7 THEN 6 ELSE -1 END "
        "WHERE extract(isodow FROM week_start) = 1"
    )
    savings_start("monday", "sunday", -1, 7)
    op.execute("ALTER TABLE profiles ALTER COLUMN week_start SET DEFAULT 7")
    op.execute("UPDATE profiles SET week_start = 7")


def downgrade() -> None:
    op.execute(
        "UPDATE meal_plans SET week_start = week_start + CASE WHEN day = 7 THEN -6 ELSE 1 END "
        "WHERE extract(isodow FROM week_start) = 7"
    )
    savings_start("sunday", "monday", 1, 1)
    op.execute("UPDATE profiles SET week_start = 1")
    op.execute("ALTER TABLE profiles ALTER COLUMN week_start DROP DEFAULT")
