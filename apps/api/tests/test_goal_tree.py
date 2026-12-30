"""The goals tree on Plans (SPEC 3.4): a month, its weeks and how full each day is."""

from datetime import date
from typing import Any

import pytest
from httpx import AsyncClient

from tests.conftest import Headers, NewUser, pick_all

pytestmark = pytest.mark.anyio
DEC = {"period": "month", "period_start": "2026-12-01"}  # today is Saturday 19 December


@pytest.fixture
async def me(new_user: NewUser) -> Headers:
    return await new_user()


async def call(client: AsyncClient, me: Headers, method: str, url: str, **body: Any) -> Any:
    response = await client.request(method, url, headers=me, json=body or None)
    assert response.status_code < 300, response.text
    return response.json() if response.content else None


async def tree(client: AsyncClient, me: Headers, month: str | None = None) -> Any:
    return await call(client, me, "GET", f"/api/goals/month{f'?month={month}' if month else ''}")


async def test_the_months_shape(client: AsyncClient, me: Headers, today: list[date]) -> None:
    plan = await tree(client, me)
    assert (plan["month"], plan["start"], plan["end"]) == ("2026-12-01", "2026-11-29", "2027-01-02")
    assert plan["goals"] == [] and len(plan["weeks"]) == 5
    january = await tree(client, me, "2027-01-01")
    assert [(w["start"], w["end"]) for w in january["weeks"]] == [
        ("2027-01-03", "2027-01-09"),
        ("2027-01-10", "2027-01-16"),
        ("2027-01-17", "2027-01-23"),
        ("2027-01-24", "2027-01-30"),
    ]
    assert [d["date"] for d in january["weeks"][0]["days"]][:2] == ["2027-01-03", "2027-01-04"]
    # It follows today: 2 January is still December's plan, 3 January opens January.
    today[0] = date(2027, 1, 2)
    assert (await tree(client, me))["month"] == "2026-12-01"
    today[0] = date(2027, 1, 3)
    assert (await tree(client, me))["month"] == "2027-01-01"


async def test_goals_amounts_and_days(client: AsyncClient, me: Headers) -> None:
    number = {"progress_mode": "target", "target_value": 70, "unit": "problems"}
    dsa = await call(client, me, "POST", "/api/goals", title="2 a day", **number, **DEC)
    hld = await call(client, me, "POST", "/api/goals", title="HLD", progress_mode="tasks", **DEC)
    week = await call(
        client,
        me,
        "POST",
        "/api/goals",
        title="Caching",
        period="week",
        period_start="2026-12-20",
        parent_id=hld["id"],
    )
    steps = f"/api/goals/{week['id']}/steps"
    await call(client, me, "POST", steps, title="Watch the video", planned_date="2026-12-21")
    await call(
        client,
        me,
        "POST",
        "/api/goals",
        title="Next month",
        period="month",
        period_start="2027-01-01",
    )

    plan = await tree(client, me)
    assert [g["title"] for g in plan["goals"]] == ["2 a day", "HLD", "Caching"]
    this_week, next_week = plan["weeks"][2], plan["weeks"][3]
    assert next_week["amounts"] == [{"goal_id": dsa["id"], "target": 14, "done": 0}]
    days = {d["date"]: d for w in plan["weeks"] for d in w["days"]}
    assert (days["2026-12-21"]["offered"], days["2026-12-20"]["offered"]) == (2, 1)
    assert days["2026-12-18"]["offered"] == 0  # gone by

    # Picked, then done.
    [todo] = await pick_all(client, me)
    await call(client, me, "PATCH", f"/api/todos/{todo['id']}", done=True)
    await call(client, me, "POST", "/api/todos", title="Milk")  # nothing to do with goals
    plan = await tree(client, me)
    assert plan["weeks"][2]["days"][-1] == {
        "date": "2026-12-19",
        "offered": 0,
        "picked": 1,
        "done": 1,
    }
    assert plan["weeks"][2]["amounts"][0]["done"] == 2 and this_week["amounts"][0]["done"] == 0


async def test_a_number_from_today_on(client: AsyncClient, me: Headers) -> None:
    body = {"progress_mode": "target", "target_value": 30, "from_today": True, **DEC}
    goal = await call(client, me, "POST", "/api/goals", title="Read", **body)
    amounts = [w["amounts"][0]["target"] for w in (await tree(client, me))["weeks"]]
    assert amounts == [0, 0, 2, 14, 14]  # 15 days left, from today
    plan = await call(client, me, "GET", f"/api/goals/{goal['id']}/breakdown")
    assert [w["target"] for w in plan["weeks"]] == amounts and plan["expected"] == 2


async def test_it_is_private(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    body = {"progress_mode": "target", "target_value": 70, **DEC}
    await call(client, me, "POST", "/api/goals", title="Mine", **body)
    theirs = await tree(client, await new_user())
    assert theirs["goals"] == []
    assert not any(d["offered"] for w in theirs["weeks"] for d in w["days"])
