"""Phase 9: Habits, Journal, Health (SPEC 3.8, 3.9, 3.12)."""

from datetime import date, timedelta
from typing import Any

import pytest
from httpx import AsyncClient

from app.habits import stats
from app.journal import mood
from tests.conftest import TODAY, Headers, NewUser

D = timedelta


def day(n: int) -> date:
    return TODAY - D(days=n)


# ---------- pure maths ----------


def test_daily_streaks_and_freezes() -> None:
    rule = stats.Rule("daily", start=day(30))
    logs = [(day(n), 1) for n in (1, 2, 3, 5, 6)]  # missed day 4, today not yet
    s = stats.stats(logs, rule, set(), TODAY)
    assert (s.streak, s.best, s.done_today, s.missed_yesterday) == (3, 3, False, False)
    # A freeze on day 4 joins the runs.
    assert stats.stats(logs, rule, {day(4)}, TODAY).streak == 6
    assert stats.stats([*logs, (TODAY, 1)], rule, set(), TODAY).streak == 4
    assert stats.stats([(day(2), 1)], rule, set(), TODAY).missed_yesterday


def test_a_skipped_day_pauses_the_streak() -> None:
    rule = stats.Rule("daily", start=day(4))
    logs = [(day(n), 1) for n in (1, 3, 4)]  # day 2 off
    assert stats.stats(logs, rule, set(), TODAY).streak == 1
    skipped = stats.stats(logs, rule, set(), TODAY, frozenset({day(2)}))
    assert skipped.streak == 3  # paused, not broken, and the day off doesn't add one
    # Not asked for, so it doesn't lower completion; yesterday skipped isn't a miss.
    assert skipped.percent == 100
    assert not stats.stats([(day(2), 1)], rule, set(), TODAY, frozenset({day(1)})).missed_yesterday


def test_weekday_and_weekly_rules() -> None:
    # TODAY is a Saturday; Mon/Wed/Fri habit done on Mon, Wed, Fri this week and Fri last week.
    mwf = stats.Rule("weekdays", weekdays=(1, 3, 5), start=day(60))
    logs = [(day(n), 1) for n in (1, 3, 5, 8)]
    s = stats.stats(logs, mwf, set(), TODAY)
    assert s.streak == 4  # Fri last week, Mon, Wed, Fri
    assert not s.missed_yesterday
    weekly = stats.Rule("weekly_count", times_per_week=3, start=day(60))
    s2 = stats.stats([(day(n), 1) for n in (1, 2, 3, 8, 9, 10)], weekly, set(), TODAY)
    assert (s2.streak, s2.unit) == (2, "w")
    assert stats.planned_between(mwf, day(5), TODAY) == 3


def test_count_habits_need_the_target() -> None:
    water = stats.Rule("daily", target_count=8, start=day(10))
    s = stats.stats([(day(1), 8), (day(2), 5)], water, set(), TODAY)
    assert s.streak == 1
    assert s.percent == 10  # 1 of the 10 days since it started (today counts only once done)


def test_mood_maths() -> None:
    week = {day(6): 2, day(5): 4, day(4): 4, day(2): 5}
    assert mood.average(week, day(6), TODAY) == 3.8
    assert mood.word(3.8) == "Good"
    assert mood.word(3.5) == "Good"
    assert mood.word(2.4) == "Meh"
    assert mood.word(None) is None
    assert mood.best_and_worst(week, day(6), TODAY) == (day(2), day(6))
    assert mood.streak({TODAY, day(1), day(2), day(4)}, TODAY) == 3
    assert mood.streak({day(1), day(2)}, TODAY) == 2


# ---------- API ----------


async def put(
    client: AsyncClient, me: Headers, path: str, body: dict[str, Any], code: int = 200
) -> Any:
    res = await client.put(path, json=body, headers=me)
    assert res.status_code == code, res.text
    return res.json()


@pytest.mark.anyio
async def test_habits_api(client: AsyncClient, new_user: NewUser) -> None:
    me, other = await new_user(), await new_user()
    res = await client.post(
        "/api/habits", json={"name": "Read 20 pages", "source": "reading"}, headers=me
    )
    assert res.status_code == 201, res.text
    read = res.json()
    water = (
        await client.post(
            "/api/habits", json={"name": "Water", "target_count": 8, "unit": "glasses"}, headers=me
        )
    ).json()
    bad = await client.post(
        "/api/habits", json={"name": "Gym", "frequency": "weekdays"}, headers=me
    )
    assert bad.status_code == 422

    h = await put(
        client, me, f"/api/habits/{read['id']}/check", {"date": TODAY.isoformat(), "count": 1}
    )
    assert (h["done_today"], h["streak"]) == (True, 1)
    h = await put(
        client, me, f"/api/habits/{water['id']}/check", {"date": TODAY.isoformat(), "count": 3}
    )
    assert (h["today_count"], h["done_today"]) == (3, False)
    await put(
        client,
        me,
        f"/api/habits/{read['id']}/check",
        {"date": (TODAY + D(days=1)).isoformat(), "count": 1},
        422,
    )

    board = (await client.get("/api/habits", headers=me)).json()
    assert (board["done_today"], board["due_today"], board["freezes_left"]) == (1, 2, 2)
    assert [x["name"] for x in board["habits"]] == ["Read 20 pages", "Water"]

    # Undo.
    h = await put(
        client, me, f"/api/habits/{read['id']}/check", {"date": TODAY.isoformat(), "count": 0}
    )
    assert h["done_today"] is False

    # Order, privacy.
    board = await put(client, me, "/api/habits/order", {"ids": [water["id"], read["id"]]})
    assert [x["name"] for x in board["habits"]] == ["Water", "Read 20 pages"]
    assert (await client.get("/api/habits", headers=other)).json()["habits"] == []
    await put(
        client,
        other,
        f"/api/habits/{read['id']}/check",
        {"date": TODAY.isoformat(), "count": 1},
        404,
    )


@pytest.mark.anyio
async def test_start_day_and_days_of_the_week(client: AsyncClient, new_user: NewUser) -> None:
    h = await new_user()

    async def add(**body: Any) -> dict[str, Any]:
        r = await client.post("/api/habits", json=body, headers=h)
        assert r.status_code == 201, r.text
        found: dict[str, Any] = r.json()
        return found

    async def due() -> int:
        n: int = (await client.get("/api/habits", headers=h)).json()["due_today"]
        return n

    # TODAY is a Saturday: a Saturday habit is due, a Sunday one isn't.
    trim = await add(name="Trim", frequency="weekdays", weekdays=[6])
    assert trim["start_date"] == TODAY.isoformat()
    await add(name="Plants", frequency="weekdays", weekdays=[7])
    assert await due() == 1

    # Before its start day nothing is due, whatever the frequency.
    later = (TODAY + D(days=3)).isoformat()
    walk = await add(name="Walk", start_date=later)
    await add(name="Run", frequency="weekly_count", times_per_week=1, start_date=later)
    assert (walk["start_date"], walk["percent"], walk["missed_yesterday"]) == (later, None, False)
    assert await due() == 1

    url = f"/api/habits/{walk['id']}"
    r = await client.patch(url, json={"start_date": TODAY.isoformat()}, headers=h)
    assert r.json()["start_date"] == TODAY.isoformat()
    assert await due() == 2
    assert (await client.patch(url, json={"start_date": None}, headers=h)).status_code == 422


@pytest.mark.anyio
async def test_freezes_and_auto_habits(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    habit = (
        await client.post("/api/habits", json={"name": "Shloka", "source": "shloka"}, headers=me)
    ).json()
    # A freeze is spent even on a day before the habit started.
    res = await client.post(
        f"/api/habits/{habit['id']}/freeze", json={"date": day(1).isoformat()}, headers=me
    )
    assert res.status_code == 200, res.text
    assert res.json()["frozen_yesterday"] is True
    assert (await client.get("/api/habits", headers=me)).json()["freezes_left"] == 1
    other = await client.post(
        f"/api/habits/{habit['id']}/freeze", json={"date": day(2).isoformat()}, headers=me
    )
    assert other.status_code == 200
    third = await client.post(
        f"/api/habits/{habit['id']}/freeze", json={"date": day(3).isoformat()}, headers=me
    )
    assert third.status_code == 422

    # Marking the shloka read ticks the habit; unmarking unticks it.
    assert (
        await client.post("/api/gita/read", json={"date": TODAY.isoformat()}, headers=me)
    ).status_code == 200
    [h] = (await client.get("/api/habits", headers=me)).json()["habits"]
    assert h["done_today"] is True
    await client.delete(f"/api/gita/read?date={TODAY.isoformat()}", headers=me)
    [h] = (await client.get("/api/habits", headers=me)).json()["habits"]
    assert h["done_today"] is False


@pytest.mark.anyio
async def test_habit_import(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    wide = "Date,Meditate,Gym\n2026-12-17,2,0\n2026-12-18,2,2\n2026-12-19,-1,2\nnot a date,2,2\n"
    res = await client.post(
        "/api/habits/import", files={"file": ("loop.csv", wide.encode(), "text/csv")}, headers=me
    )
    assert res.status_code == 200, res.text
    assert res.json() == {"habits_created": 2, "days_logged": 4, "skipped_rows": 1}
    long = "habit,date,count\nMeditate,16/12/2026,1\nRead,2026-12-18,1\n"
    res = await client.post(
        "/api/habits/import", files={"file": ("x.csv", long.encode(), "text/csv")}, headers=me
    )
    assert res.json()["habits_created"] == 1
    board = (await client.get("/api/habits", headers=me)).json()["habits"]
    meditate = next(h for h in board if h["name"] == "Meditate")
    assert meditate["start_date"] == "2026-12-16"
    assert meditate["missed_yesterday"] is False and meditate["streak"] == 3


@pytest.mark.anyio
async def test_journal_api(client: AsyncClient, new_user: NewUser) -> None:
    me, other = await new_user(), await new_user()
    habit = (
        await client.post("/api/habits", json={"name": "Journal", "source": "journal"}, headers=me)
    ).json()
    e = await put(client, me, f"/api/journal/day/{TODAY}", {"mood": 4})
    assert (e["exists"], e["mood"]) == (True, 4)
    [h] = (await client.get("/api/habits", headers=me)).json()["habits"]
    assert h["done_today"] is False  # a mood alone isn't writing
    e = await put(
        client,
        me,
        f"/api/journal/day/{TODAY}",
        {"good": "Shipped notes\nand more", "thankful": "Family"},
    )
    assert (e["mood"], e["good"]) == (4, "Shipped notes\nand more")
    [h] = (await client.get("/api/habits", headers=me)).json()["habits"]
    assert h["id"] == habit["id"] and h["done_today"] is True

    month_ago = date(2026, 11, 19)
    await put(
        client,
        me,
        f"/api/journal/day/{month_ago}",
        {"mood": 2, "future_note": "Hope you finished the planner"},
    )
    await put(client, me, f"/api/journal/day/{day(1)}", {"mood": 5, "bad": "Slept late"})
    await put(client, me, f"/api/journal/day/{TODAY + D(days=1)}", {"mood": 3}, 422)

    page = (await client.get("/api/journal/entries?limit=2", headers=me)).json()
    assert [(i["date"], i["first_line"]) for i in page["items"]] == [
        (TODAY.isoformat(), "Shipped notes"),
        (day(1).isoformat(), "Slept late"),
    ]
    assert page["next_before"] == day(1).isoformat()
    found = (await client.get("/api/journal/entries?q=planner", headers=me)).json()["items"]
    assert [i["date"] for i in found] == [month_ago.isoformat()]

    m = (await client.get("/api/journal/mood", headers=me)).json()
    assert (m["week"]["average"], m["week"]["word"]) == (4.5, "Great")
    assert m["week"]["best"]["date"] == day(1).isoformat()
    assert m["streak"] == 2 and m["written_days"] == 3
    assert len(m["last30"]) == 30 and len(m["weeks"]) == 8
    assert {d["date"] for d in m["year"]} == {
        month_ago.isoformat(),
        day(1).isoformat(),
        TODAY.isoformat(),
    }

    today = (await client.get("/api/today", headers=me)).json()
    assert any(a["area"] == "Journal" and "planner" in a["meta"] for a in today["attention"])

    # Clearing everything removes the entry.
    e = await put(client, me, f"/api/journal/day/{day(1)}", {"mood": None, "bad": ""})
    assert e["exists"] is False
    assert (await client.get(f"/api/journal/day/{TODAY}", headers=other)).json()["exists"] is False


@pytest.mark.anyio
async def test_health_api(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    h = (await client.get(f"/api/health/day/{TODAY}", headers=me)).json()
    assert (
        h["water"] == 0
        and h["targets"]["water"] == 8
        and len(h["self_care"]) == 4
        and len(h["sleep_week"]) == 7
    )
    h = await put(client, me, f"/api/health/day/{TODAY}", {"water": 3, "sleep_hours": 7.5})
    h = await put(client, me, f"/api/health/day/{TODAY}", {"steps": 6400})
    assert (h["water"], h["steps"], h["sleep_hours"]) == (3, 6400, 7.5)
    assert h["sleep_week"][-1] == {"date": TODAY.isoformat(), "hours": 7.5}

    gym = (
        await client.post("/api/habits", json={"name": "Gym", "source": "workout"}, headers=me)
    ).json()
    body = {
        "title": "Push day",
        "exercises": [
            {"name": "Push-ups", "detail": "3 x 12", "done": True},
            {"name": "Plank", "done": False},
        ],
    }
    h = await put(client, me, f"/api/health/workout/{TODAY}", body)
    assert h["workout"]["done"] is False
    body["exercises"][1]["done"] = True  # type: ignore[index]
    h = await put(client, me, f"/api/health/workout/{TODAY}", body)
    assert h["workout"]["done"] is True
    [habit] = (await client.get("/api/habits", headers=me)).json()["habits"]
    assert habit["id"] == gym["id"] and habit["done_today"]
    tomorrow_view = (await client.get(f"/api/health/day/{TODAY}", headers=me)).json()
    assert tomorrow_view["workout"]["title"] == "Push day"

    item = h["self_care"][0]
    h = await put(client, me, f"/api/health/self-care/{item['id']}/day/{TODAY}", {"done": True})
    assert h["self_care"][0]["done"] is True
    res = await client.post("/api/health/self-care", json={"name": "Floss"}, headers=me)
    assert [i["name"] for i in res.json()["self_care"]][-1] == "Floss"

    week = await put(
        client,
        me,
        "/api/health/meals",
        {
            "week_start": TODAY.isoformat(),
            "day": 1,
            "meal": "lunch",
            "dish": "Dal rice",
            "ingredients": ["Dal", "Rice", "rice"],
        },
    )
    week = await put(
        client,
        me,
        "/api/health/meals",
        {
            "week_start": TODAY.isoformat(),
            "day": 2,
            "meal": "dinner",
            "dish": "Khichdi",
            "ingredients": ["Rice", "Moong dal"],
        },
    )
    assert week["week_start"] == "2026-12-13"
    assert week["groceries"][0] == {"name": "Rice", "meals": 2}
    week = await put(
        client,
        me,
        "/api/health/meals",
        {"week_start": "2026-12-16", "day": 1, "meal": "lunch", "dish": ""},
    )
    assert [m["dish"] for m in week["meals"]] == ["Khichdi"]


@pytest.mark.anyio
async def test_skip_a_day_off(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    gym = (await client.post("/api/habits", json={"name": "Gym"}, headers=me)).json()
    url = f"/api/habits/{gym['id']}/skip"
    res = await client.post(url, json={"date": TODAY.isoformat()}, headers=me)
    assert res.status_code == 200, res.text
    assert res.json()["skipped_today"] is True
    board = (await client.get("/api/habits", headers=me)).json()
    assert board["due_today"] == 0  # a day off isn't due
    assert board["freezes_left"] == 2  # and costs no freeze

    ahead = (TODAY + D(days=3)).isoformat()
    assert (await client.post(url, json={"date": ahead}, headers=me)).json()["skips"] == [
        TODAY.isoformat(),
        ahead,
    ]
    for bad in (day(1), TODAY + D(days=8)):  # the past is for freezes; a week ahead at most
        assert (
            await client.post(url, json={"date": bad.isoformat()}, headers=me)
        ).status_code == 422
    weekly = (
        await client.post(
            "/api/habits",
            json={"name": "Run", "frequency": "weekly_count", "times_per_week": 3},
            headers=me,
        )
    ).json()
    res = await client.post(
        f"/api/habits/{weekly['id']}/skip", json={"date": TODAY.isoformat()}, headers=me
    )
    assert res.status_code == 422

    res = await client.delete(f"{url}/{TODAY.isoformat()}", headers=me)
    assert res.json()["skipped_today"] is False
    # Done already: nothing to skip.
    await client.put(
        f"/api/habits/{gym['id']}/check", json={"date": TODAY.isoformat(), "count": 1}, headers=me
    )
    assert (await client.post(url, json={"date": TODAY.isoformat()}, headers=me)).status_code == 422
