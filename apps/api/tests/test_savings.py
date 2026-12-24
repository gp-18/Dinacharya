"""Savings: the 52-week challenge, its maths, the API and the Sunday-night reminder."""

import datetime as dt
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from httpx import AsyncClient
from sqlalchemy import select

from app.core import db
from app.profiles.models import ProfileRow
from app.reminders.registry import Tick
from app.savings.hooks import savings_sunday
from app.savings.plan import monday_of, week_number, weekly_amounts
from tests.conftest import TODAY, Headers, NewUser
from tests.test_reminders import user_id

MONDAY = dt.date(2026, 12, 14)  # the week of TODAY (Saturday 19 Dec)
LADDER = {"title": "₹100 ladder", "start_amount": 100, "goal_amount": 137_800}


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


def test_weeks_run_monday_to_sunday() -> None:
    assert monday_of(TODAY) == MONDAY and monday_of(MONDAY) == MONDAY
    assert week_number(MONDAY, MONDAY + dt.timedelta(days=6)) == 1
    assert week_number(MONDAY, MONDAY + dt.timedelta(days=7)) == 2
    assert week_number(MONDAY, MONDAY - dt.timedelta(days=1)) == 0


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
async def test_create_tick_and_untick(client: AsyncClient, me: Headers) -> None:
    c = await call(client, me, "POST", "/api/savings", LADDER, 201)
    assert (c["start_date"], c["end_date"]) == ("2026-12-14", "2027-12-12")
    assert (c["current_week"], c["weeks_owed"], c["owed_amount"], c["next_week"]) == (1, 1, 100, 1)
    assert [w["amount"] for w in c["weeks"][:3]] == [100, 200, 300]
    assert c["weeks"][1]["starts_on"] == "2026-12-21"

    week = f"/api/savings/{c['id']}/weeks"
    c = await call(client, me, "PUT", f"{week}/1")
    assert (c["saved"], c["weeks_saved"], c["weeks_owed"], c["next_week"]) == (100, 1, 0, 2)
    assert c["weeks"][0]["saved_on"] == TODAY.isoformat()
    assert (await call(client, me, "PUT", f"{week}/1"))["weeks_saved"] == 1  # idempotent

    # Any box counts, in any order: the biggest one keeps you ahead too.
    c = await call(client, me, "PUT", f"{week}/52")
    assert (c["saved"], c["weeks_saved"], c["weeks_owed"]) == (5_300, 2, 0)

    c = await call(client, me, "DELETE", f"{week}/1")
    assert (c["saved"], c["weeks_owed"], c["next_week"]) == (5_200, 0, 1)
    c = await call(client, me, "DELETE", f"{week}/52")
    assert (c["weeks_saved"], c["weeks_owed"]) == (0, 1)
    assert (await call(client, me, "DELETE", f"{week}/52"))["weeks_saved"] == 0  # idempotent

    renamed = await call(client, me, "PATCH", f"/api/savings/{c['id']}", {"title": "  Bike fund "})
    assert renamed["title"] == "Bike fund"
    assert [x["id"] for x in await call(client, me, "GET", "/api/savings")] == [c["id"]]
    await call(client, me, "DELETE", f"/api/savings/{c['id']}", code=204)
    assert await call(client, me, "GET", "/api/savings") == []


@pytestmark_api
async def test_behind_counts_the_smallest_open_weeks(client: AsyncClient, me: Headers) -> None:
    body = {**LADDER, "start_date": "2026-11-25"}  # a Wednesday, 4 weeks back
    c = await call(client, me, "POST", "/api/savings", body, 201)
    assert (c["start_date"], c["current_week"]) == ("2026-11-23", 4)
    assert (c["weeks_owed"], c["owed_amount"]) == (4, 100 + 200 + 300 + 400)
    c = await call(client, me, "PUT", f"/api/savings/{c['id']}/weeks/2")
    assert (c["weeks_owed"], c["owed_amount"]) == (3, 100 + 300 + 400)

    later = {**LADDER, "start_date": "2027-01-04"}
    future = await call(client, me, "POST", "/api/savings", later, 201)
    assert (future["current_week"], future["weeks_owed"]) == (None, 0)
    earlier = {**LADDER, "start_date": "2025-01-06"}
    done = await call(client, me, "POST", "/api/savings", earlier, 201)
    assert (done["current_week"], done["weeks_owed"]) == (None, 52)


@pytestmark_api
@pytest.mark.parametrize(
    "body",
    [
        {**LADDER, "goal_amount": 5_195},  # less than 52 * ₹100
        {**LADDER, "start_amount": 102},  # not a multiple of ₹5
        {**LADDER, "goal_amount": 137_801},
        {**LADDER, "start_amount": 0},
        {**LADDER, "title": "   "},
    ],
)
async def test_bad_challenges_are_refused(client: AsyncClient, me: Headers, body: Any) -> None:
    await call(client, me, "POST", "/api/savings", body, 422)


@pytestmark_api
async def test_challenges_are_private(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    c = await call(client, me, "POST", "/api/savings", LADDER, 201)
    other = await new_user()
    assert await call(client, other, "GET", "/api/savings") == []
    await call(client, other, "PUT", f"/api/savings/{c['id']}/weeks/1", code=404)
    await call(client, other, "DELETE", f"/api/savings/{c['id']}", code=404)
    await call(client, me, "PUT", f"/api/savings/{c['id']}/weeks/53", code=422)
    await call(client, me, "PUT", f"/api/savings/{c['id']}/weeks/0", code=422)


# ---------- the Sunday-night reminder ----------


async def due_at(me: Headers, local: dt.datetime) -> list[Any]:
    async with db.get_sessionmaker()() as session:
        profile = await session.scalar(select(ProfileRow).where(ProfileRow.user_id == user_id(me)))
        assert profile is not None
        at = local.replace(tzinfo=ZoneInfo(profile.timezone))
        tick = Tick(session, profile, at - dt.timedelta(minutes=5), at + dt.timedelta(minutes=1))
        return await savings_sunday(tick)


@pytestmark_api
async def test_sunday_8pm_reminder_only_when_the_week_is_open(
    client: AsyncClient, me: Headers
) -> None:
    await call(client, me, "GET", "/api/me")  # creates the profile
    c = await call(client, me, "POST", "/api/savings", LADDER, 201)
    sunday_8pm = dt.datetime(2026, 12, 20, 20, 0)

    [due] = await due_at(me, sunday_8pm)
    assert (due.source, str(due.source_id), due.url) == ("savings", c["id"], "/savings")
    assert due.title == "Savings · week 1"
    assert due.body == "Put ₹100 aside for ₹100 ladder and tick week 1."

    assert await due_at(me, sunday_8pm - dt.timedelta(hours=1)) == []  # not 8 pm yet
    assert await due_at(me, dt.datetime(2026, 12, 19, 20, 0)) == []  # a Saturday

    await call(client, me, "PUT", f"/api/savings/{c['id']}/weeks/1")
    assert await due_at(me, sunday_8pm) == []  # ticked: nothing to say

    # Two weeks later with week 2 and 3 open.
    [due] = await due_at(me, dt.datetime(2027, 1, 3, 20, 0))
    assert due.title == "Savings · week 3"
    assert due.body == "2 weeks to catch up on ₹100 ladder: ₹500 in all."
