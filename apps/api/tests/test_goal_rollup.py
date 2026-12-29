"""Finished weekly goals move the monthly goal they feed (SPEC 3.4). Today is 19 December."""

from datetime import date
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient

from app.goals.rollup import empty_weeks, extra_amount
from app.goals.units import same_unit
from tests.conftest import Headers, NewUser

DEC = "2026-12-01"
pytestmark_api = pytest.mark.anyio


def test_units() -> None:
    assert same_unit("Hours ", "h") and same_unit("₹", "rupees") and same_unit(None, "")
    assert same_unit("Problems", "problems")
    assert not same_unit("h", "min") and not same_unit("problems", None)


def test_empty_weeks() -> None:
    dec = date(2026, 12, 1)
    first = date(2026, 11, 30)  # December's weeks start 30 Nov, 7, 14, 21 and 28 Dec
    assert empty_weeks(dec, first=first, taken={first}) == 4
    assert empty_weeks(dec, first=first, taken={first, date(2026, 12, 14)}) == 3
    last = date(2026, 12, 28)
    assert empty_weeks(dec, first=last, taken={last}) == 0
    # January's first Thursday is the 7th; the week of 28 December is December's.
    jan = date(2027, 1, 4)
    assert empty_weeks(date(2027, 1, 1), first=last, taken={last}) == 4
    assert empty_weeks(date(2027, 1, 1), first=jan, taken={jan}) == 3


@pytest.mark.parametrize(
    ("from_weeks", "own", "extra"), [(5, 0, 5), (5, 2, 3), (1, 2, 0), (-2, 2, -2), (-2, 0, -2)]
)
def test_the_same_work_counts_once(from_weeks: int, own: int, extra: int) -> None:
    assert extra_amount(Decimal(from_weeks), Decimal(own)) == extra


@pytest.fixture
async def me(new_user: NewUser) -> Headers:
    return await new_user()


async def call(client: AsyncClient, me: Headers, method: str, url: str, **body: Any) -> Any:
    response = await client.request(method, url, headers=me, json=body or None)
    assert response.status_code < 300, response.text
    return response.json() if response.content else None


async def month_goal(client: AsyncClient, me: Headers, **body: Any) -> Any:
    base = {"title": "Learn SQL", "period": "month", "period_start": DEC, "progress_mode": "tasks"}
    return await call(client, me, "POST", "/api/goals", **{**base, **body})


async def week_goal(client: AsyncClient, me: Headers, parent: Any, start: str, **body: Any) -> Any:
    base = {"title": "Joins", "period": "week", "period_start": start, "parent_id": parent["id"]}
    return await call(client, me, "POST", "/api/goals", **{**base, **body})


async def progress(client: AsyncClient, me: Headers, goal: Any) -> Any:
    return (await call(client, me, "GET", f"/api/goals/{goal['id']}"))["progress"]


async def finish(client: AsyncClient, me: Headers, goal: Any, status: str = "done") -> None:
    await call(client, me, "PATCH", f"/api/goals/{goal['id']}", status=status)


@pytestmark_api
async def test_finishing_a_weeks_steps_moves_the_month(client: AsyncClient, me: Headers) -> None:
    month = await month_goal(client, me)
    week = await week_goal(client, me, month, "2026-12-14", progress_mode="tasks")
    url = f"/api/goals/{week['id']}/steps"
    await call(client, me, "POST", url, title="Read")
    steps = (await call(client, me, "POST", url, title="Practise"))["steps"]

    await call(client, me, "PATCH", f"{url}/{steps[0]['id']}", done=True)
    p = await progress(client, me, month)  # half a week isn't a finished one
    assert (p["done"], p["total"], p["percent"]) == (0, 3, 0)

    await call(client, me, "PATCH", f"{url}/{steps[1]['id']}", done=True)
    p = await progress(client, me, month)
    # Weeks 21 and 28 December have no goal yet, so this is one of three.
    assert (p["done"], p["total"], p["percent"]) == (1, 3, 33)
    assert (p["weeks_done"], p["weeks_total"], p["weeks_empty"]) == (1, 3, 2)

    await call(client, me, "PATCH", f"{url}/{steps[1]['id']}", done=False)
    assert (await progress(client, me, month))["done"] == 0


@pytestmark_api
async def test_weeks_count_beside_the_months_own_steps(client: AsyncClient, me: Headers) -> None:
    month = await month_goal(client, me)
    for title in ("Pick a course", "Build a project"):
        await call(client, me, "POST", f"/api/goals/{month['id']}/steps", title=title)
    first = await week_goal(client, me, month, "2026-12-07")
    dropped = await week_goal(client, me, month, "2026-12-14")
    await finish(client, me, first)
    await finish(client, me, dropped, "dropped")
    p = await progress(client, me, month)
    assert (p["done"], p["total"], p["weeks_empty"]) == (1, 3, 0)

    listed = await call(client, me, "GET", "/api/progress?period=month")
    [mine] = [c for c in listed["commitments"] if c["title"] == "Learn SQL"]
    assert mine["meta"] == "1 of 3 steps and weekly goals"

    # Unlinking the week takes its part back out.
    await call(client, me, "PATCH", f"/api/goals/{first['id']}", parent_id=None)
    p = await progress(client, me, month)
    assert (p["done"], p["total"]) == (0, 2)


@pytestmark_api
async def test_a_slider_goal_is_left_alone(client: AsyncClient, me: Headers) -> None:
    month = await month_goal(client, me, progress_mode="manual")
    await call(client, me, "PATCH", f"/api/goals/{month['id']}", manual_progress=40)
    await finish(client, me, await week_goal(client, me, month, "2026-12-14"))
    p = await progress(client, me, month)
    assert (p["percent"], p["weeks_total"]) == (40, 0)


@pytestmark_api
async def test_a_finished_week_adds_its_amount_everywhere(client: AsyncClient, me: Headers) -> None:
    month = await month_goal(
        client, me, title="40 hours", progress_mode="target", target_value=40, unit="h"
    )
    week = await week_goal(
        client, me, month, "2026-12-07", progress_mode="target", target_value=10, unit="hours"
    )
    other = await week_goal(
        client, me, month, "2026-12-07", progress_mode="target", target_value=3, unit="problems"
    )
    log = f"/api/goals/{week['id']}/logs"
    await call(client, me, "POST", f"/api/goals/{month['id']}/logs", value=2, date="2026-12-08")
    await call(client, me, "POST", f"/api/goals/{other['id']}/logs", value=3, date="2026-12-08")
    await call(client, me, "POST", log, value=6, date="2026-12-08")
    assert (await progress(client, me, month))["done"] == 2  # not finished yet

    await call(client, me, "POST", log, value=4, date="2026-12-09")
    p = await progress(client, me, month)
    assert (p["done"], p["percent"], p["from_weeks"]) == (12, 30, 10)

    plan = await call(client, me, "GET", f"/api/goals/{month['id']}/breakdown")
    cells = {c["date"]: c["done"] for w in plan["weeks"] for c in w["days"]}
    assert (plan["done"], cells["2026-12-08"], cells["2026-12-09"]) == (12, 8, 4)

    shown = await call(client, me, "GET", "/api/progress?period=month")
    [area] = [a for a in shown["areas"] if a["key"] == f"goal:{month['id']}"]
    assert area["done"] == 12

    # Weekly planning and Re-plan both see 28 hours left.
    draft = await call(client, me, "GET", "/api/plan/week")
    [target] = [t for t in draft["targets"] if t["goal_id"] == month["id"]]
    assert target["remaining"] == 28
    plan = await call(client, me, "POST", f"/api/goals/{month['id']}/replan")
    left = [c["target"] or 0 for w in plan["weeks"] for c in w["days"] if c["date"] >= "2026-12-19"]
    assert sum(left) == 28


@pytestmark_api
async def test_ticking_both_shares_counts_the_work_once(client: AsyncClient, me: Headers) -> None:
    number = {"progress_mode": "target", "unit": "problems"}
    month = await month_goal(client, me, title="DSA", target_value=62, **number)
    week = await week_goal(client, me, month, "2026-12-14", target_value=21, **number)
    todos = (await call(client, me, "GET", "/api/todos"))["items"]
    assert {t["goal_id"]: t["share"]["value"] for t in todos} == {month["id"]: 2, week["id"]: 3}
    for t in todos:
        await call(client, me, "PATCH", f"/api/todos/{t['id']}", done=True)
    await finish(client, me, week)
    p = await progress(client, me, month)
    assert (p["done"], p["from_weeks"]) == (3, 1)


@pytestmark_api
async def test_only_my_weeks_count(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    month = await month_goal(client, me)
    other = await new_user()
    body = {"title": "x", "period": "week", "period_start": DEC, "parent_id": month["id"]}
    assert (await client.post("/api/goals", headers=other, json=body)).status_code == 422
    assert (await progress(client, me, month))["weeks_total"] == 0
