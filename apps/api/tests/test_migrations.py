import asyncio
from datetime import date, timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4

import asyncpg
import pytest
from alembic import command
from alembic.config import Config

from app.goals.periods import days, month_weeks, next_month, span

USER_TABLES = {
    "profiles",
    "goals",
    "goal_targets",
    "goal_steps",
    "goal_logs",
    "todos",
    "inbox_items",
}


async def _rls_tables(database: str) -> set[str]:
    conn = await asyncpg.connect(database)
    try:
        rows = await conn.fetch(
            "select relname from pg_class"
            " where relrowsecurity and relnamespace = 'public'::regnamespace"
        )
        return {r["relname"] for r in rows}
    finally:
        await conn.close()


@pytest.mark.anyio
async def test_every_user_table_has_rls(database: str) -> None:
    assert await _rls_tables(database) >= USER_TABLES


def test_migrations_downgrade_and_upgrade_cleanly() -> None:
    config = Config(str(Path(__file__).resolve().parent.parent / "alembic.ini"))
    command.downgrade(config, "base")
    command.upgrade(config, "head")


WEEKS_BEFORE = "0023"


def _run(database: str, *statements: tuple[str, list[Any]]) -> list[Any]:
    async def go() -> list[Any]:
        conn = await asyncpg.connect(database)
        try:
            return [await conn.fetch(sql, *args) for sql, args in statements]
        finally:
            await conn.close()

    return asyncio.run(go())


def test_goals_move_to_sunday_weeks(database: str) -> None:
    """0024: weekly goals start a day earlier; a month keeps only its own weeks' days."""
    config = Config(str(Path(__file__).resolve().parent.parent / "alembic.ini"))
    month = next_month(next_month(date.today()))
    calendar_days = days(month, next_month(month) - timedelta(days=1))
    first, last = span("month", month)
    monday = first + timedelta(days=8)  # the second week, Monday to Sunday
    user, daily, total, week = uuid4(), uuid4(), uuid4(), uuid4()
    goal = (
        "insert into goals (id, user_id, title, period, period_start, progress_mode, target_value,"
        " status, manual_progress) values ($1, $2, 'G', $3, $4, 'target', $5, 'active', 0)"
    )
    target = "insert into goal_targets (user_id, goal_id, level, date, target_value) values "
    each = "($1, $2, 'day', unnest($3::date[]), unnest($4::numeric[]))"
    uneven = [3] + [1] * (len(calendar_days) - 1)
    command.downgrade(config, WEEKS_BEFORE)
    try:
        _run(
            database,
            ("insert into auth.users (id) values ($1)", [user]),
            (goal, [daily, user, "month", month, 2 * len(calendar_days)]),
            (goal, [total, user, "month", month, sum(uneven)]),
            (goal, [week, user, "week", monday, 14]),
            (target + each, [user, daily, calendar_days, [2] * len(calendar_days)]),
            (target + each, [user, total, calendar_days, uneven]),
            (target + "($1, $2, 'week', $3, 0)", [user, daily, month]),
            (target + each, [user, week, days(monday, monday + timedelta(days=6)), [2] * 7]),
            (
                "insert into weekly_plans (user_id, week_start, lesson, days_off)"
                " values ($1, $2, '', '{}')",
                [user, monday],
            ),
        )
    finally:
        command.upgrade(config, "head")

    day_rows = (
        "select date, target_value as value from goal_targets"
        " where goal_id = $1 and level = $2 order by date"
    )
    size = "select target_value, period_start from goals where id = $1"
    got = _run(
        database,
        (size, [daily]),
        (day_rows, [daily, "day"]),
        (day_rows, [daily, "week"]),
        (size, [total]),
        (day_rows, [total, "day"]),
        (size, [week]),
        (day_rows, [week, "day"]),
        ("select week_start from weekly_plans where user_id = $1", [user]),
    )
    inside = [d for d in calendar_days if first <= d <= last]
    assert got[0][0]["target_value"] == 2 * len(inside)  # still 2 a day
    assert [(r["date"], r["value"]) for r in got[1]] == [(d, 2) for d in inside]
    assert [r["date"] for r in got[2]] == [s for s, _ in month_weeks(month)]
    assert sum(r["value"] for r in got[2]) == 2 * len(inside)
    # An uneven one keeps its total, on the days that are left.
    assert got[3][0]["target_value"] == sum(uneven) == sum(r["value"] for r in got[4])
    assert [r["date"] for r in got[4]] == inside
    sunday = monday - timedelta(days=1)
    assert got[5][0]["period_start"] == sunday == got[7][0]["week_start"]
    assert [r["date"] for r in got[6]] == days(sunday, sunday + timedelta(days=6))


def test_meals_and_savings_move_to_sunday_weeks(database: str) -> None:
    """0025: a meal keeps its date; savings weeks start a day earlier."""
    config = Config(str(Path(__file__).resolve().parent.parent / "alembic.ini"))
    monday, user = date(2026, 12, 14), uuid4()
    meal = (
        "insert into meal_plans (user_id, week_start, day, meal, dish, ingredients)"
        " values ($1, $2, $3, 'lunch', 'Dal', '{}')"
    )
    where = (
        "select week_start, day from meal_plans where user_id = $1 order by week_start, day",
        [user],
    )
    before = [(monday, 1), (monday, 7), (monday + timedelta(days=7), 1)]
    command.downgrade(config, "0024")
    try:
        _run(
            database,
            ("insert into auth.users (id) values ($1)", [user]),
            *((meal, [user, *slot]) for slot in before),
            (
                "insert into savings_challenges (user_id, start_date) values ($1, $2)",
                [user, monday],
            ),
        )
    finally:
        command.upgrade(config, "head")
    sunday = monday - timedelta(days=1)
    start = ("select start_date from savings_challenges where user_id = $1", [user])
    meals, savings = _run(database, where, start)
    next_sunday = sunday + timedelta(days=7)
    assert [tuple(m) for m in meals] == [(sunday, 1), (next_sunday, 1), (next_sunday, 7)]
    assert savings[0]["start_date"] == sunday
    try:
        command.downgrade(config, "0024")
        assert [tuple(m) for m in _run(database, where)[0]] == before
    finally:
        command.upgrade(config, "head")
