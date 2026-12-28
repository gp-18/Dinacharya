"""Patterns on Progress: days with vs without enough sleep, a workout or an hour of focus."""

import datetime as dt
from decimal import Decimal

import pytest
from httpx import AsyncClient

from app.core import db
from app.planning.patterns import compare
from app.wellbeing.models import DailyLogRow
from tests.conftest import TODAY, Headers, NewUser
from tests.test_reminders import user_id


def test_compare_needs_five_days_each_side_and_a_real_difference() -> None:
    good = [(True, 4.0)] * 5 + [(False, 3.0)] * 5
    c = compare(good, "mood")
    assert c is not None and (c.with_value, c.without_value, c.days_with) == (4.0, 3.0, 5)
    assert compare(good[1:], "mood") is None  # only 4 days with
    assert compare([(True, 3.2)] * 5 + [(False, 3.0)] * 5, "mood") is None  # too small
    assert compare([(True, 110.0)] * 5 + [(False, 100.0)] * 5, "focus") is None  # under 15%
    assert compare([(True, 130.0)] * 5 + [(False, 100.0)] * 5, "focus") is not None


@pytest.fixture
async def me(new_user: NewUser, client: AsyncClient) -> Headers:
    headers = await new_user()
    await client.get("/api/me", headers=headers)
    return headers


@pytest.mark.anyio
async def test_sleep_and_mood_pattern(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    user = user_id(me)
    async with db.get_sessionmaker()() as s, s.begin():
        for i in range(1, 13):
            day = TODAY - dt.timedelta(days=i)
            rested = i % 2 == 0
            s.add(
                DailyLogRow(
                    user_id=user, log_date=day, sleep_hours=Decimal("8" if rested else "5.5")
                )
            )
    for i in range(1, 13):
        day = TODAY - dt.timedelta(days=i)
        r = await client.put(
            f"/api/journal/day/{day}", headers=me, json={"mood": 4 if i % 2 == 0 else 2}
        )
        assert r.status_code == 200, r.text

    got = (await client.get("/api/plan/patterns", headers=me)).json()
    [p] = [p for p in got["items"] if p["key"] == "sleep_mood"]
    assert (p["with_value"], p["without_value"], p["days_with"], p["days_without"]) == (4, 2, 6, 6)
    assert p["condition"] == "slept 7.5 h or more"
    assert got["days_logged"] == 12
    other = (await client.get("/api/plan/patterns", headers=await new_user())).json()
    assert other["items"] == [] and other["days_logged"] == 0
