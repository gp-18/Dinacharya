from datetime import date
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient

from app.pomodoro.router import goal_amount
from app.progress.maths import (
    achievement,
    commitment_status,
    day_hours,
    month_buckets,
    percent,
    window,
)
from tests.conftest import Headers, NewUser

D = Decimal
TODAY = date(2026, 12, 19)


def test_windows() -> None:
    assert window("week", TODAY) == (date(2026, 12, 13), date(2026, 12, 19))
    assert window("month", TODAY) == (date(2026, 12, 1), date(2026, 12, 31))
    assert window("day", TODAY) == (TODAY, TODAY)


def test_a_month_is_cut_into_sunday_weeks() -> None:
    january = month_buckets(date(2027, 1, 1))
    labels = [label.replace("\N{EN DASH}", "-") for label, _, _ in january]
    assert labels == ["1-2", "3-9", "10-16", "17-23", "24-30", "31"]
    assert january[1][1:] == (date(2027, 1, 3), date(2027, 1, 9))
    assert len(month_buckets(date(2026, 2, 1))) == 4  # February 2026 starts on a Sunday


def test_achievement_caps_each_area() -> None:
    assert achievement([(D(10), D(5)), (D(1), D(2))]) == 75  # 100% and 50%
    assert achievement([(D(3), D(0))]) is None
    assert percent(D(3), D(4)) == 75 and percent(1, 0) is None


def test_commitment_status() -> None:
    week = {"start": date(2026, 12, 14), "end": date(2026, 12, 20)}
    assert commitment_status(finished=True, pct=10, today=TODAY, **week) == "done"
    assert (
        commitment_status(finished=False, pct=80, today=TODAY, **week) == "on_track"
    )  # 6/7 gone: 86%
    assert commitment_status(finished=False, pct=40, today=TODAY, **week) == "behind"
    assert commitment_status(finished=False, pct=0, today=date(2026, 12, 14), **week) == "not_yet"
    assert commitment_status(finished=False, pct=0, today=date(2026, 12, 1), **week) == "not_yet"


def test_day_hours_widen_to_fit() -> None:
    assert day_hours([]) == range(6, 23)
    assert day_hours([5 * 60, 23 * 60 + 30]) == range(5, 24)


def test_goal_amount_units() -> None:
    assert goal_amount("h", 90) == D("1.50")
    assert goal_amount("minutes", 25) == D(25)
    assert goal_amount("problems", 25) is None


pytestmark_api = pytest.mark.anyio


@pytest.fixture
async def me(new_user: NewUser) -> Headers:
    return await new_user()


async def post(client: AsyncClient, headers: Headers, path: str, body: dict[str, Any]) -> Any:
    response = await client.post(path, headers=headers, json=body)
    assert response.status_code in (200, 201), response.text
    return response.json()


@pytestmark_api
async def test_pomodoro_feeds_todo_goal_and_progress(client: AsyncClient, me: Headers) -> None:
    goal = await post(
        client,
        me,
        "/api/goals",
        {
            "title": "System design",
            "period": "week",
            "period_start": "2026-12-14",
            "progress_mode": "target",
            "target_value": 7,
            "unit": "h",
        },
    )
    todo = await post(client, me, "/api/todos", {"title": "Rate limiter", "goal_id": goal["id"]})
    session = await post(
        client,
        me,
        "/api/pomodoro/sessions",
        {
            "todo_id": todo["id"],
            "started_at": "2026-12-19T09:00:00+05:30",
            "ended_at": "2026-12-19T10:30:00+05:30",
            "planned_min": 90,
        },
    )
    assert session["minutes"] == 90 and session["goal_id"] == goal["id"]
    todos = (await client.get("/api/todos", headers=me)).json()["items"]
    assert next(t for t in todos if t["id"] == todo["id"])["actual_minutes"] == 90
    g = (await client.get(f"/api/goals/{goal['id']}", headers=me)).json()
    assert g["progress"]["done"] == 1.5

    await post(
        client,
        me,
        "/api/time-blocks",
        {"title": "Deep work", "kind": "focus", "start_time": "09:00", "end_time": "11:00"},
    )
    week = (await client.get("/api/progress", headers=me, params={"period": "week"})).json()
    assert (week["start"], week["end"]) == ("2026-12-13", "2026-12-19")
    sat = next(b for b in week["bars"] if b["start"] == "2026-12-19")
    assert (sat["planned_minutes"], sat["achieved_minutes"], sat["percent"]) == (120, 90, 75)
    assert not any(b["future"] for b in week["bars"])  # Saturday is the week's last day
    keys = {a["key"]: a for a in week["areas"]}
    assert keys["focus"]["done"] == 90 and keys["focus"]["planned"] == 120
    assert keys[f"goal:{goal['id']}"]["done"] == 1.5
    assert week["commitments"][0]["title"] == "System design"
    assert week["achievement"] is not None

    day = (await client.get("/api/progress", headers=me, params={"period": "day"})).json()
    nine = next(b for b in day["bars"] if b["label"] == "9 am")
    assert nine["planned_minutes"] == 60 and nine["achieved_minutes"] == 60

    sessions = (await client.get("/api/pomodoro/sessions", headers=me)).json()
    assert len(sessions) == 1


@pytestmark_api
async def test_pomodoro_validation(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    bad = {
        "started_at": "2026-12-19T10:00:00+05:30",
        "ended_at": "2026-12-19T09:00:00+05:30",
        "planned_min": 25,
    }
    assert (await client.post("/api/pomodoro/sessions", headers=me, json=bad)).status_code == 422
    todo = await post(client, me, "/api/todos", {"title": "Mine"})
    other = await new_user()
    ok_times = {
        "started_at": "2026-12-19T09:00:00+05:30",
        "ended_at": "2026-12-19T09:25:00+05:30",
        "planned_min": 25,
    }
    response = await client.post(
        "/api/pomodoro/sessions", headers=other, json={**ok_times, "todo_id": todo["id"]}
    )
    assert response.status_code == 404


@pytestmark_api
async def test_pomodoro_counts_focused_minutes_not_pauses(client: AsyncClient, me: Headers) -> None:
    todo = await post(client, me, "/api/todos", {"title": "Read a chapter"})
    # A 25-minute focus paused for 20 minutes: 45 on the wall clock, 25 focused.
    paused = await post(
        client,
        me,
        "/api/pomodoro/sessions",
        {
            "todo_id": todo["id"],
            "started_at": "2026-12-19T09:00:00+05:30",
            "ended_at": "2026-12-19T09:45:00+05:30",
            "planned_min": 25,
            "focused_min": 25,
        },
    )
    assert paused["minutes"] == 25
    # Stopped early after 10 focused minutes: unfinished, but the minutes still count.
    stopped = await post(
        client,
        me,
        "/api/pomodoro/sessions",
        {
            "todo_id": todo["id"],
            "started_at": "2026-12-19T11:00:00+05:30",
            "ended_at": "2026-12-19T11:12:00+05:30",
            "planned_min": 25,
            "focused_min": 10,
            "completed": False,
        },
    )
    assert stopped["minutes"] == 10
    todos = (await client.get("/api/todos", headers=me)).json()["items"]
    assert next(t for t in todos if t["id"] == todo["id"])["actual_minutes"] == 35
    day = (await client.get("/api/progress", headers=me, params={"period": "week"})).json()
    sat = next(b for b in day["bars"] if b["start"] == "2026-12-19")
    assert sat["achieved_minutes"] == 35

    # Focused minutes can't exceed the time between start and end.
    too_many = {
        "started_at": "2026-12-19T13:00:00+05:30",
        "ended_at": "2026-12-19T13:10:00+05:30",
        "planned_min": 25,
        "focused_min": 25,
    }
    response = await client.post("/api/pomodoro/sessions", headers=me, json=too_many)
    assert response.status_code == 422
