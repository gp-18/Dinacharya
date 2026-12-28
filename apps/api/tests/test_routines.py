"""Routines (SPEC 3.8): one checklist, one reminder."""

import datetime as dt
from typing import Any

import pytest
from httpx import AsyncClient

from app.habits.hooks import habit_reminders
from app.routines.hooks import names_line, routine_reminders
from tests.conftest import Headers, NewUser
from tests.test_nudges import IST, run

pytestmark = pytest.mark.anyio


def test_names_line() -> None:
    assert names_line(["Water"]) == "Water"
    assert (
        names_line(["Water", "Shloka", "Walk", "Read", "Tea"]) == "Water, Shloka, Walk and 2 more"
    )


async def habit(client: AsyncClient, me: Headers, name: str, **extra: Any) -> str:
    res = await client.post(
        "/api/habits", headers=me, json={"name": name, "remind_at": "07:10", **extra}
    )
    assert res.status_code == 201, res.text
    return str(res.json()["id"])


async def test_routine_groups_habits_into_one_reminder(
    client: AsyncClient, new_user: NewUser
) -> None:
    me, other = await new_user(), await new_user()
    water = await habit(client, me, "Water")
    walk = await habit(client, me, "Walk")
    gym = await habit(client, me, "Gym", frequency="weekdays", weekdays=[1])  # Mondays
    alone = await habit(client, me, "Alone")
    body = {"name": "Morning", "remind_at": "07:00", "habit_ids": [walk, water, gym]}
    assert (await client.post("/api/routines", headers=other, json=body)).status_code == 422
    made = await client.post("/api/routines", headers=me, json=body)
    assert made.status_code == 201
    [routine] = made.json()
    assert routine["habit_ids"] == [walk, water, gym]  # the order given
    board = (await client.get("/api/habits", headers=me)).json()
    assert {h["name"]: h["routine_id"] for h in board["habits"]}["Alone"] is None

    seven = dt.datetime(2026, 12, 19, 7, 2, tzinfo=IST)  # Saturday
    [due] = await run(me, client, routine_reminders, seven)
    assert (due.title, due.body) == ("Morning routine", "2 to tick: Walk, Water.")
    assert due.url == f"/routine?id={routine['id']}"
    # Only the habit outside the routine still reminds by itself.
    assert [d.title for d in await run(me, client, habit_reminders, seven)] == ["Alone"]

    # Done, or a day off: not asked for. Nothing left: no reminder.
    check = {"date": "2026-12-19", "count": 1}
    await client.put(f"/api/habits/{walk}/check", headers=me, json=check)
    [due] = await run(me, client, routine_reminders, seven)
    assert due.body == "1 to tick: Water."
    await client.post(f"/api/habits/{water}/skip", headers=me, json={"date": "2026-12-19"})
    assert await run(me, client, routine_reminders, seven) == []

    # Without its own reminder, the habits remind by themselves again.
    url = f"/api/routines/{routine['id']}"
    assert (await client.put(url, headers=other, json=body)).status_code == 404
    await client.put(url, headers=me, json={"name": "Morning", "habit_ids": [gym, walk]})
    sunday = dt.datetime(2026, 12, 20, 7, 2, tzinfo=IST)
    assert await run(me, client, routine_reminders, sunday) == []
    titles = {d.title for d in await run(me, client, habit_reminders, sunday)}
    assert titles == {"Water", "Walk", "Alone"}

    assert (await client.delete(url, headers=me)).json() == []
    board = (await client.get("/api/habits", headers=me)).json()
    assert len(board["habits"]) == 4 and all(h["routine_id"] is None for h in board["habits"])
    assert alone in {h["id"] for h in board["habits"]}


async def test_a_habit_is_in_one_routine(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    a, b = await habit(client, me, "A"), await habit(client, me, "B")
    await client.post("/api/routines", headers=me, json={"name": "Morning", "habit_ids": [a, b]})
    both = (
        await client.post("/api/routines", headers=me, json={"name": "Evening", "habit_ids": [b]})
    ).json()
    assert [(r["name"], r["habit_ids"]) for r in both] == [("Morning", [a]), ("Evening", [b])]
