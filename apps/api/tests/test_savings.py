"""Savings: the 52-week challenge, its maths, the API and the Saturday-night reminder."""

import datetime as dt
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from httpx import AsyncClient
from sqlalchemy import select

from app.core import db
from app.core.weeks import week_start
from app.profiles.models import ProfileRow
from app.reminders.registry import Tick
from app.savings.hooks import savings_saturday
from app.savings.plan import week_number, weekly_amounts
from tests.conftest import TODAY, Headers, NewUser
from tests.test_reminders import user_id

SUNDAY = dt.date(2026, 12, 13)  # the week of TODAY (Saturday 19 Dec)


# ---------- maths ----------


def test_the_100_ladder_is_exact() -> None:
    assert weekly_amounts(100, 137_800) == [100 * n for n in range(1, 53)]


@pytest.mark.parametrize(("start", "goal"), [(75, 100_000), (50, 52_000), (5, 260), (10, 7_005)])
def test_any_ladder_adds_up_in_round_amounts(start: int, goal: int) -> None:
    amounts = weekly_amounts(start, goal)
    assert len(amounts) == 52 and sum(amounts) == goal and amounts[0] == start
    assert all(a % 5 == 0 and a >= 5 for a in amounts)
    assert amounts == sorted(amounts)


def test_lakh_in_a_year_matches_the_chart() -> None:
    amounts = weekly_amounts(75, 100_000)
    assert amounts[:3] == [75, 145, 220] and abs(amounts[-1] - 3_770) <= 5


def test_weeks_run_sunday_to_saturday() -> None:
    assert week_start(TODAY) == SUNDAY and week_start(SUNDAY) == SUNDAY
    assert week_number(SUNDAY, SUNDAY + dt.timedelta(days=6)) == 1
    assert week_number(SUNDAY, SUNDAY + dt.timedelta(days=7)) == 2
    assert week_number(SUNDAY, SUNDAY - dt.timedelta(days=1)) == 0


# ---------- API ----------

pytestmark_api = pytest.mark.anyio


@pytest.fixture
async def me(new_user: NewUser) -> Headers:
    return await new_user()


async def call(
    client: AsyncClient, me: Headers, method: str, path: str, body: Any = None, code: int = 200
) -> Any:
    response = await client.request(method, path, headers=me, json=body)
    assert response.status_code == code, response.text
    return response.json() if response.content else None


@pytestmark_api
async def test_start_tick_untick_and_reset(client: AsyncClient, me: Headers) -> None:
    assert await call(client, me, "GET", "/api/savings") is None
    c = await call(client, me, "POST", "/api/savings", {}, 201)
    assert (c["title"], c["start_amount"], c["goal_amount"]) == ("A lakh in a year", 75, 100_000)
    assert (c["start_date"], c["end_date"]) == ("2026-12-13", "2027-12-11")
    assert (c["current_week"], c["weeks_owed"], c["owed_amount"], c["next_week"]) == (1, 1, 75, 1)
    week2 = c["weeks"][1]
    assert (week2["amount"], week2["starts_on"], week2["due_on"]) == (
        145,
        "2026-12-20",
        "2026-12-26",
    )
    assert sum(w["amount"] for w in c["weeks"]) == 100_000

    c = await call(client, me, "PUT", "/api/savings/weeks/1")
    assert (c["saved"], c["weeks_saved"], c["weeks_owed"], c["next_week"]) == (75, 1, 0, 2)
    assert c["weeks"][0]["saved_on"] == TODAY.isoformat()
    assert (await call(client, me, "PUT", "/api/savings/weeks/1"))["weeks_saved"] == 1  # idempotent

    # Any box counts, in any order: the biggest one keeps you ahead too.
    c = await call(client, me, "PUT", "/api/savings/weeks/52")
    assert (c["weeks_saved"], c["weeks_owed"]) == (2, 0)
    c = await call(client, me, "DELETE", "/api/savings/weeks/1")
    assert (c["weeks_owed"], c["next_week"]) == (0, 1)
    c = await call(client, me, "DELETE", "/api/savings/weeks/52")
    assert (c["weeks_saved"], c["weeks_owed"], c["saved"]) == (0, 1, 0)

    await call(client, me, "POST", "/api/savings", {}, 422)  # one challenge at a time
    await call(client, me, "DELETE", "/api/savings", code=204)
    assert await call(client, me, "GET", "/api/savings") is None
    await call(client, me, "PUT", "/api/savings/weeks/1", code=404)


@pytestmark_api
async def test_behind_counts_the_smallest_open_weeks(client: AsyncClient, me: Headers) -> None:
    c = await call(client, me, "POST", "/api/savings", {"start_date": "2026-11-25"}, 201)
    assert (c["start_date"], c["current_week"]) == ("2026-11-22", 4)
    w = weekly_amounts(75, 100_000)
    assert (c["weeks_owed"], c["owed_amount"]) == (4, w[0] + w[1] + w[2] + w[3])
    c = await call(client, me, "PUT", "/api/savings/weeks/2")
    assert (c["weeks_owed"], c["owed_amount"]) == (3, w[0] + w[2] + w[3])


@pytestmark_api
async def test_not_started_and_ended(client: AsyncClient, new_user: NewUser) -> None:
    later, earlier = await new_user(), await new_user()
    future = await call(client, later, "POST", "/api/savings", {"start_date": "2027-01-04"}, 201)
    assert (future["current_week"], future["weeks_owed"]) == (None, 0)
    done = await call(client, earlier, "POST", "/api/savings", {"start_date": "2025-01-06"}, 201)
    assert (done["current_week"], done["weeks_owed"]) == (None, 52)


@pytestmark_api
async def test_challenges_are_private(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    await call(client, me, "POST", "/api/savings", {}, 201)
    other = await new_user()
    assert await call(client, other, "GET", "/api/savings") is None
    await call(client, other, "PUT", "/api/savings/weeks/1", code=404)
    await call(client, me, "PUT", "/api/savings/weeks/53", code=422)
    await call(client, me, "PUT", "/api/savings/weeks/0", code=422)


# ---------- the Saturday-night reminder ----------


async def due_at(me: Headers, local: dt.datetime) -> list[Any]:
    async with db.get_sessionmaker()() as session:
        profile = await session.scalar(select(ProfileRow).where(ProfileRow.user_id == user_id(me)))
        assert profile is not None
        at = local.replace(tzinfo=ZoneInfo(profile.timezone))
        tick = Tick(session, profile, at - dt.timedelta(minutes=5), at + dt.timedelta(minutes=1))
        return await savings_saturday(tick)


@pytestmark_api
async def test_saturday_8pm_reminder_only_when_the_week_is_open(
    client: AsyncClient, me: Headers
) -> None:
    await call(client, me, "GET", "/api/me")  # creates the profile
    await call(client, me, "POST", "/api/savings", {}, 201)
    saturday_8pm = dt.datetime(2026, 12, 19, 20, 0)

    [due] = await due_at(me, saturday_8pm)
    assert (due.source, due.source_id, due.url) == ("savings", user_id(me), "/savings")
    assert due.title == "Savings · week 1"
    assert due.body == "Put ₹75 aside tonight and tick week 1."

    assert await due_at(me, saturday_8pm - dt.timedelta(hours=1)) == []  # not 8 pm yet
    assert await due_at(me, dt.datetime(2026, 12, 20, 20, 0)) == []  # a Sunday

    await call(client, me, "PUT", "/api/savings/weeks/1")
    assert await due_at(me, saturday_8pm) == []  # ticked: nothing to say

    # Two weeks later with weeks 2 and 3 open.
    [due] = await due_at(me, dt.datetime(2027, 1, 2, 20, 0))
    assert due.title == "Savings · week 3"
    assert due.body == "2 weeks to catch up: ₹365 in all."


@pytestmark_api
async def test_no_challenge_no_reminder(client: AsyncClient, me: Headers) -> None:
    await call(client, me, "GET", "/api/me")  # creates the profile
    assert await due_at(me, dt.datetime(2026, 12, 19, 20, 0)) == []
