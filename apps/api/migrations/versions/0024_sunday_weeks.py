"""goals and weekly plans: weeks run Sunday to Saturday, and a month plans whole weeks

Data only. Weekly goals and weekly plans move from their Monday to the Sunday before it.
Monthly number goals that aren't over get their week totals for the new weeks, and the
targets on days that now belong to another month's plan (1, 2 and 31 January 2027) go: the
same amount every day means a smaller total ("2 a day" is 56 over 28 days, not 62 over 31);
any other total stays, shared over the days that are left.

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-30
"""

from collections.abc import Sequence
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

import sqlalchemy as sa
from alembic import op

revision: str = "0024"
down_revision: str | None = "0023"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ZERO = Decimal(0)


def month_weeks(month: date) -> list[tuple[date, date]]:
    """Sunday to Saturday, for the weeks whose Wednesday is in the month (a frozen copy)."""
    start = month - timedelta(days=month.isoweekday() % 7)
    if (start + timedelta(days=3)).replace(day=1) != month:
        start += timedelta(days=7)
    weeks = []
    while (start + timedelta(days=3)).replace(day=1) == month:
        weeks.append((start, start + timedelta(days=6)))
        start += timedelta(days=7)
    return weeks


def share(total: Decimal, count: int) -> list[Decimal]:
    """Equal parts that add up exactly: whole numbers for a whole total, else cents."""
    unit = Decimal(1) if total == total.to_integral_value() else Decimal("0.01")
    base, extra = divmod(int(total / unit), count)
    return [(base + (i < extra)) * unit for i in range(count)]


def rows(sql: str, **params: Any) -> Sequence[Any]:
    return op.get_bind().execute(sa.text(sql), params).all()


def run(sql: str, **params: Any) -> None:
    op.get_bind().execute(sa.text(sql), params)


def drop_day(target_id: Any) -> None:
    """Remove a day's target and the open to-do picked from it."""
    run("DELETE FROM todos WHERE goal_target_id = :id AND done_at IS NULL", id=target_id)
    run("DELETE FROM goal_targets WHERE id = :id", id=target_id)


def upgrade() -> None:
    zones = {
        r.id: r.today
        for r in rows("SELECT id, (now() AT TIME ZONE timezone)::date AS today FROM profiles")
    }
    for week in rows("SELECT id, user_id, period_start FROM goals WHERE period = 'week'"):
        if week.period_start.isoweekday() == 1:
            move_week(week, zones.get(week.user_id) or date.today())
    run(
        "UPDATE weekly_plans SET week_start = week_start - 1 "
        "WHERE extract(isodow FROM week_start) = 1"
    )
    for month in rows(
        "SELECT id, user_id, period_start, target_value FROM goals "
        "WHERE period = 'month' AND progress_mode = 'target' AND target_value > 0"
    ):
        refit_month(month, zones.get(month.user_id) or date.today())


def move_week(week: Any, today: date) -> None:
    sunday = week.period_start - timedelta(days=1)
    run("UPDATE goals SET period_start = :day WHERE id = :id", day=sunday, id=week.id)
    run(
        "UPDATE goal_targets SET date = :day WHERE goal_id = :id AND level = 'week'",
        day=sunday,
        id=week.id,
    )
    last = sunday + timedelta(days=7)  # the Sunday the week used to end on
    old = next(
        iter(
            rows(
                "SELECT t.id, t.target_value, EXISTS (SELECT 1 FROM todos d "
                "WHERE d.goal_target_id = t.id AND d.done_at IS NOT NULL) AS done "
                "FROM goal_targets t WHERE t.goal_id = :id AND t.level = 'day' AND t.date = :day",
                id=week.id,
                day=last,
            )
        ),
        None,
    )
    if old is None or old.done or last < today:
        return  # nothing on it, or it's history
    if sunday >= today:
        run("DELETE FROM todos WHERE goal_target_id = :id AND done_at IS NULL", id=old.id)
        run("UPDATE goal_targets SET date = :day WHERE id = :id", day=sunday, id=old.id)
        return
    drop_day(old.id)  # this week: its Sunday is gone, so its last day takes the share
    run(
        "UPDATE goal_targets SET target_value = target_value + :value WHERE id = ("
        "SELECT id FROM goal_targets WHERE goal_id = :id AND level = 'day' AND date >= :today "
        "ORDER BY date DESC LIMIT 1)",
        value=old.target_value,
        id=week.id,
        today=today,
    )


def refit_month(month: Any, today: date) -> None:
    weeks = month_weeks(month.period_start)
    first, last = weeks[0][0], weeks[-1][1]
    targets = rows(
        "SELECT t.id, t.date, t.target_value, EXISTS (SELECT 1 FROM todos d "
        "WHERE d.goal_target_id = t.id AND d.done_at IS NOT NULL) AS done FROM goal_targets t "
        "WHERE t.goal_id = :id AND t.level = 'day' ORDER BY t.date",
        id=month.id,
    )
    outside = [t for t in targets if not first <= t.date <= last and t.date >= today and not t.done]
    ahead = [t for t in targets if first <= t.date <= last and t.date >= today]
    if outside and ahead:
        dropped = sum((t.target_value for t in outside), ZERO)
        if len({t.target_value for t in targets}) == 1:
            run(
                "UPDATE goals SET target_value = target_value - :value WHERE id = :id",
                value=dropped,
                id=month.id,
            )
        else:
            for t, extra in zip(ahead, share(dropped, len(ahead)), strict=True):
                run(
                    "UPDATE goal_targets SET target_value = target_value + :value WHERE id = :id",
                    value=extra,
                    id=t.id,
                )
        for t in outside:
            drop_day(t.id)
    run("DELETE FROM goal_targets WHERE goal_id = :id AND level = 'week'", id=month.id)
    for start, end in weeks:
        run(
            "INSERT INTO goal_targets (user_id, goal_id, level, date, target_value) "
            "SELECT :user, :id, 'week', :start, coalesce(sum(target_value), 0) FROM goal_targets "
            "WHERE goal_id = :id AND level = 'day' AND date BETWEEN :start AND :end",
            user=month.user_id,
            id=month.id,
            start=start,
            end=end,
        )


def downgrade() -> None:
    """Weeks go back to Monday. The months' day targets stay as they are."""
    run(
        "UPDATE goals SET period_start = period_start + 1 "
        "WHERE period = 'week' AND extract(isodow FROM period_start) = 7"
    )
    run(
        "UPDATE weekly_plans SET week_start = week_start + 1 "
        "WHERE extract(isodow FROM week_start) = 7"
    )
