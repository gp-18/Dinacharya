"""Goal work on the days ahead: shown before it's made, and made once (SPEC 3.3, 3.6)."""

from datetime import date, timedelta
from typing import Any

import pytest
from httpx import AsyncClient

from tests.conftest import TODAY, Headers, NewUser, pick_all

pytestmark = pytest.mark.anyio

NUMBER = {"title": "2 problems daily", "progress_mode": "target", "target_value": 70}  # 35 days
DEC = {"period": "month", "period_start": "2026-12-01"}  # today is Saturday 19 December
DAY = "2026-12-24"


@pytest.fixture
async def me(new_user: NewUser) -> Headers:
    return await new_user()


async def call(client: AsyncClient, me: Headers, method: str, url: str, **body: Any) -> Any:
    response = await client.request(method, url, headers=me, json=body or None)
    assert response.status_code < 300, response.text
    return response.json() if response.content else None


async def test_replan_keeps_todays_todo(client: AsyncClient, me: Headers) -> None:
    goal = await call(client, me, "POST", "/api/goals", **NUMBER, **DEC)
    [before] = await pick_all(client, me)
    for _ in range(2):
        await call(client, me, "POST", f"/api/goals/{goal['id']}/replan")
        [todo] = (await call(client, me, "GET", "/api/todos"))["items"]
        assert todo["id"] == before["id"] and todo["share"]["value"] > 2


async def day(client: AsyncClient, me: Headers, date: str = DAY) -> tuple[list[Any], list[Any]]:
    got = await call(client, me, "GET", f"/api/todos?date={date}")
    return got["items"], got["planned"]


async def make(client: AsyncClient, me: Headers, work: Any, time: str | None = None) -> Any:
    body = {"kind": work["kind"], "id": work["id"], "time": time}
    return await call(client, me, "POST", "/api/todos/planned", **body)


async def test_a_later_day_shows_what_goals_will_ask_for(client: AsyncClient, me: Headers) -> None:
    number = await call(client, me, "POST", "/api/goals", **NUMBER, **DEC)
    hld = await call(client, me, "POST", "/api/goals", title="HLD", progress_mode="tasks", **DEC)
    step = {"title": "Load balancers", "planned_date": DAY}
    await call(client, me, "POST", f"/api/goals/{hld['id']}/steps", **step)
    today = {"period": "day", "period_start": DAY}
    await call(client, me, "POST", "/api/goals", title="Mock interview", **today)

    items, planned = await day(client, me)
    assert items == []  # looking saves nothing
    assert [(p["kind"], p["title"]) for p in planned] == [
        ("target", "2 problems daily"),
        ("step", "Load balancers"),
        ("goal", "Mock interview"),
    ]
    assert planned[0]["share"]["value"] == 2 and planned[0]["chain"][0]["id"] == number["id"]
    assert (await day(client, me, "2026-12-10"))[1] == []  # never for days gone by

    for work in planned:
        made = await make(client, me, work, "09:00")
        assert (made["title"], made["date"], made["time"]) == (work["title"], DAY, "09:00:00")
        assert (await make(client, me, work))["id"] == made["id"]
    items, planned = await day(client, me)
    assert len(items) == 3 and planned == []

    # Removing one offers it again.
    await call(client, me, "DELETE", f"/api/todos/{items[0]['id']}")
    items, planned = await day(client, me)
    assert len(items) == 2 and len(planned) == 1


async def week_total(client: AsyncClient, me: Headers, goal: Any, start: str, end: str) -> float:
    plan = await call(client, me, "GET", f"/api/goals/{goal['id']}/breakdown")
    days = [c for w in plan["weeks"] for c in w["days"] if start <= c["date"] <= end]
    return sum(c["target"] or 0 for c in days)


async def test_a_weeks_amount(client: AsyncClient, me: Headers) -> None:
    goal = await call(client, me, "POST", "/api/goals", **NUMBER, **DEC)
    url = f"/api/goals/{goal['id']}/week"
    # Next week, asked for by any of its days: only that week changes.
    plan = await call(client, me, "PUT", url, date="2026-12-23", value=20)
    assert await week_total(client, me, goal, "2026-12-20", "2026-12-26") == 20
    assert await week_total(client, me, goal, "2026-12-27", "2027-01-02") == 14
    assert await week_total(client, me, goal, "2026-11-29", "2026-12-19") == 42
    cards = {
        w["start"]: (w["target"], sum(c["target"] or 0 for c in w["days"])) for w in plan["weeks"]
    }
    assert all(target == total for target, total in cards.values())

    # This week: Sunday to Friday keep their 12, today takes the rest.
    await call(client, me, "PUT", url, date=str(TODAY), value=16)
    assert await week_total(client, me, goal, "2026-12-13", "2026-12-18") == 12
    assert (await day(client, me, str(TODAY)))[1][0]["share"]["value"] == 4

    # December's last week runs into January.
    await call(client, me, "PUT", url, date="2027-01-01", value=7)
    assert await week_total(client, me, goal, "2026-12-27", "2027-01-02") == 7


async def test_a_weeks_amount_is_checked(
    client: AsyncClient, me: Headers, new_user: NewUser
) -> None:
    goal = await call(client, me, "POST", "/api/goals", **NUMBER, **DEC)
    words = await call(client, me, "POST", "/api/goals", title="HLD", progress_mode="tasks", **DEC)

    async def status(who: Headers, target: Any, when: str, value: float = 5) -> int:
        body = {"date": when, "value": value}
        url = f"/api/goals/{target['id']}/week"
        return (await client.put(url, headers=who, json=body)).status_code

    assert await status(me, goal, "2026-12-08") == 422  # over
    assert await status(me, goal, "2027-01-06") == 422  # not in December
    assert await status(me, words, "2026-12-23") == 422  # no number
    assert await status(me, goal, "2026-12-23", -1) == 422
    assert await status(await new_user(), goal, "2026-12-23") == 404


async def test_planned_work_is_private_and_real(
    client: AsyncClient, me: Headers, new_user: NewUser
) -> None:
    await call(client, me, "POST", "/api/goals", **NUMBER, **DEC)
    [work] = (await day(client, me))[1]
    body = {"kind": "target", "id": work["id"]}
    other = await new_user()
    assert (await client.post("/api/todos/planned", headers=other, json=body)).status_code == 404
    wrong = {"kind": "step", "id": work["id"]}
    assert (await client.post("/api/todos/planned", headers=me, json=wrong)).status_code == 404


async def test_todos_made_ahead_follow_their_goal(client: AsyncClient, me: Headers) -> None:
    goal = await call(client, me, "POST", "/api/goals", **NUMBER, **DEC)
    url = f"/api/goals/{goal['id']}"
    made = await make(client, me, (await day(client, me))[1][0], "09:00")

    await call(client, me, "PATCH", url, target_value=105, title="3 problems daily")
    [todo], planned = await day(client, me)
    assert todo["id"] == made["id"] and planned == []
    assert (todo["title"], todo["share"]["value"], todo["time"]) == (
        "3 problems daily",
        3,
        "09:00:00",
    )
    # 24 December is a Thursday: switched off, then on again.
    await call(client, me, "PATCH", url, work_days=[0, 1, 2])
    assert await day(client, me) == ([], [])
    await call(client, me, "PATCH", url, work_days=[0, 1, 2, 3])
    [work] = (await day(client, me))[1]
    await make(client, me, work)
    await call(client, me, "PATCH", url, status="dropped")
    assert await day(client, me) == ([], [])


async def test_a_steps_todo_moves_with_it(client: AsyncClient, me: Headers) -> None:
    goal = await call(client, me, "POST", "/api/goals", title="HLD", progress_mode="tasks", **DEC)
    url = f"/api/goals/{goal['id']}/steps"
    step = (await call(client, me, "POST", url, title="Caching", planned_date=DAY))["steps"][0]
    made = await make(client, me, (await day(client, me))[1][0], "10:00")
    await call(client, me, "PATCH", f"{url}/{step['id']}", planned_date="2026-12-26")
    assert await day(client, me) == ([], [])
    assert (await day(client, me, "2026-12-26"))[0][0]["id"] == made["id"]
    await call(client, me, "DELETE", f"{url}/{step['id']}")
    assert await day(client, me, "2026-12-26") == ([], [])


async def test_finishing_ahead_counts_today(client: AsyncClient, me: Headers) -> None:
    goal = await call(client, me, "POST", "/api/goals", **NUMBER, **DEC)
    made = await make(client, me, (await day(client, me))[1][0])
    await call(client, me, "PATCH", f"/api/todos/{made['id']}", done=True)
    plan = await call(client, me, "GET", f"/api/goals/{goal['id']}/breakdown")
    done = {c["date"]: c["done"] for w in plan["weeks"] for c in w["days"] if c["done"]}
    assert done == {str(TODAY): 2}


async def test_the_calendar_shows_goal_work(client: AsyncClient, me: Headers) -> None:
    # The calendar reads the real clock, so this one plans next month.
    first = (date.today().replace(day=1) + timedelta(days=32)).replace(day=1)
    month = {"period": "month", "period_start": str(first)}
    await call(client, me, "POST", "/api/goals", **NUMBER, **month)
    hld = await call(client, me, "POST", "/api/goals", title="HLD", progress_mode="tasks", **month)
    when = str(first + timedelta(days=13))
    step = {"title": "Load balancers", "planned_date": when}
    await call(client, me, "POST", f"/api/goals/{hld['id']}/steps", **step)

    url = f"/api/calendar?start={when}&end={when}"
    [chip] = await call(client, me, "GET", url)
    assert (chip["kind"], chip["title"], chip["done"]) == ("goal", "2 from your goals", False)
    assert chip["href"] == f"/calendar?view=day&date={when}"

    work = (await day(client, me, when))[1]
    await make(client, me, work[1], "09:00")  # one with a time stands on its own
    chip, timed = await call(client, me, "GET", url)
    assert chip["title"] == "2 problems daily"  # a single one goes by its name
    assert (timed["kind"], timed["title"], timed["time"]) == ("todo", "Load balancers", "09:00:00")
    # A block for the same to-do (Plan my day) shows instead of it.
    todo_id = (await day(client, me, when))[0][0]["id"]
    block = {"title": "LB", "date": when, "start_time": "09:00", "end_time": "10:00"}
    await call(client, me, "POST", "/api/time-blocks", **block, todo_id=todo_id)
    assert [i["kind"] for i in await call(client, me, "GET", url)] == ["goal", "block"]
