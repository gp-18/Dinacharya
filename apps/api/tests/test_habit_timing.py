"""Reminder suggestions from when habits are usually done."""

import datetime as dt
from zoneinfo import ZoneInfo

import pytest
from httpx import AsyncClient
from sqlalchemy import update

from app.core import db
from app.habits.models import HabitLogRow
from app.habits.timing import suggest, usual_time
from tests.conftest import TODAY, Headers, NewUser

IST = ZoneInfo("Asia/Kolkata")


def t(h: int, m: int) -> dt.time:
    return dt.time(h, m)


def test_usual_time_is_the_rounded_median_of_five_or_more() -> None:
    assert usual_time([t(7, 31), t(7, 42), t(7, 38), t(9, 0)]) is None
    assert usual_time([t(7, 31), t(7, 42), t(7, 38), t(9, 0), t(6, 50)]) == t(7, 40)


def test_suggest_only_without_a_reminder_or_when_it_is_far_off() -> None:
    times = [t(7, 40)] * 5
    assert suggest(times, None) == t(7, 40)
    assert suggest(times, t(7, 20)) is None  # 20 minutes off: close enough
    assert suggest(times, t(6, 30)) == t(7, 40)


@pytest.fixture
async def me(new_user: NewUser, client: AsyncClient) -> Headers:
    headers = await new_user()
    await client.get("/api/me", headers=headers)
    return headers


@pytest.mark.anyio
async def test_suggestions_use_same_day_check_in_times(
    client: AsyncClient, me: Headers, new_user: NewUser
) -> None:
    habit = (
        await client.post("/api/habits", headers=me, json={"name": "Walk", "remind_at": "06:00"})
    ).json()
    days = [TODAY - dt.timedelta(days=i) for i in range(6)]
    for day in days:
        r = await client.put(
            f"/api/habits/{habit['id']}/check", headers=me, json={"date": str(day), "count": 1}
        )
        assert r.status_code == 200, r.text
    async with db.get_sessionmaker()() as s, s.begin():
        for i, day in enumerate(days):
            made = dt.datetime.combine(day, t(7, 30 + i), IST)
            if i == 5:
                made += dt.timedelta(days=1)  # ticked the next morning: ignored
            await s.execute(
                update(HabitLogRow)
                .where(HabitLogRow.habit_id == habit["id"], HabitLogRow.log_date == day)
                .values(created_at=made)
            )

    got = (await client.get("/api/habits/suggestions", headers=me)).json()
    assert got == [{"habit_id": habit["id"], "at": "07:30:00", "samples": 5}]
    assert (await client.get("/api/habits/suggestions", headers=await new_user())).json() == []

    await client.patch(f"/api/habits/{habit['id']}", headers=me, json={"remind_at": "07:30"})
    assert (await client.get("/api/habits/suggestions", headers=me)).json() == []
