"""Goals and to-dos against a real database (SPEC 3.4, 3.6)."""

from datetime import date, timedelta
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient

from app.goals.breakdown import breakdown
from tests.conftest import TODAY, Headers, NewUser, pick_all

pytestmark = pytest.mark.anyio

DSA = {
    "title": "60 DSA problems",
    "period": "month",
    "period_start": "2026-12-05",
    "progress_mode": "target",
    "target_value": 60,
    "unit": "problems",
}


def share_on(total: int, day: date) -> float:
    """The default breakdown's daily share for a December goal."""
    rows = breakdown("month", date(2026, 12, 1), Decimal(total))
    return float(next(r.value for r in rows if r.level == "day" and r.date == day))


async def create_goal(client: AsyncClient, headers: Headers, **body: Any) -> dict[str, Any]:
    response = await client.post("/api/goals", headers=headers, json=body)
    assert response.status_code == 201, response.text
    return response.json()


async def todos(client: AsyncClient, headers: Headers, day: date | None = None) -> list[Any]:
    params = {"date": day.isoformat()} if day else {}
    response = await client.get("/api/todos", headers=headers, params=params)
    assert response.status_code == 200, response.text
    return response.json()["items"]


@pytest.fixture
async def me(new_user: NewUser) -> Headers:
    return await new_user()


# ---------- goals ----------


async def test_goal_is_stored_by_period_start(client: AsyncClient, me: Headers) -> None:
    goal = await create_goal(client, me, **DSA)
    assert goal["period_start"] == "2026-12-01"
    assert goal["period_end"] == "2027-01-02"
    progress = goal["progress"]
    assert (progress["done"], progress["total"], progress["percent"]) == (0, 60, 0)

    listed = (await client.get("/api/goals", headers=me)).json()
    assert [g["id"] for g in listed] == [goal["id"]]
    # December's plan runs to Saturday 2 January, so January's starts on the 3rd.
    january = (await client.get("/api/goals?start=2027-01-03&end=2027-01-30", headers=me)).json()
    assert january == []


async def test_target_goal_needs_a_value(client: AsyncClient, me: Headers) -> None:
    body = {**DSA, "target_value": None}
    assert (await client.post("/api/goals", headers=me, json=body)).status_code == 422


@pytest.mark.parametrize(
    ("child", "parent_period", "message"),
    [
        ({"period": "month", "period_start": "2026-12-01"}, "month", "can't have a parent"),
        ({"period": "week", "period_start": "2026-12-14"}, "week", "must be a month goal"),
        ({"period": "week", "period_start": "2027-02-01"}, "month", "must overlap"),
    ],
)
async def test_parent_rules(
    client: AsyncClient, me: Headers, child: dict[str, str], parent_period: str, message: str
) -> None:
    parent = await create_goal(
        client, me, title="Parent", period=parent_period, period_start="2026-12-14"
    )
    response = await client.post(
        "/api/goals", headers=me, json={"title": "Child", **child, "parent_id": parent["id"]}
    )
    assert response.status_code == 422
    assert message in response.json()["detail"]


async def test_goals_are_private(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    goal = await create_goal(client, me, **DSA)
    other = await new_user()
    assert (await client.get(f"/api/goals/{goal['id']}", headers=other)).status_code == 404
    patch = await client.patch(f"/api/goals/{goal['id']}", headers=other, json={"title": "x"})
    assert patch.status_code == 404
    assert (await client.get("/api/goals", headers=other)).json() == []


async def test_manual_logs_feed_target_goals_only(client: AsyncClient, me: Headers) -> None:
    goal = await create_goal(client, me, **DSA)
    logged = await client.post(f"/api/goals/{goal['id']}/logs", headers=me, json={"value": 15})
    assert logged.json()["progress"]["percent"] == 25

    manual = await create_goal(client, me, title="Calm", period="week", period_start="2026-12-14")
    response = await client.post(f"/api/goals/{manual['id']}/logs", headers=me, json={"value": 1})
    assert response.status_code == 422


# ---------- goal-derived to-dos ----------


async def offered(client: AsyncClient, headers: Headers, day: date = TODAY) -> list[Any]:
    response = await client.get("/api/todos", headers=headers, params={"date": day.isoformat()})
    planned: list[Any] = response.json()["planned"]
    return planned


async def test_todays_share_is_a_todo_only_when_picked(client: AsyncClient, me: Headers) -> None:
    goal = await create_goal(client, me, **DSA)
    [work] = await offered(client, me)
    assert (work["kind"], work["title"]) == ("target", DSA["title"])
    assert await todos(client, me) == []  # looking adds nothing
    items = await pick_all(client, me)
    assert len(items) == 1 and await offered(client, me) == []
    assert items[0]["work_id"] == work["id"]
    todo = items[0]
    assert (todo["source"], todo["title"], todo["date"]) == ("goal", DSA["title"], "2026-12-19")
    assert todo["share"] == {"value": share_on(60, TODAY), "unit": "problems"}
    assert [g["id"] for g in todo["chain"]] == [goal["id"]]
    # Picking it again makes nothing new.
    body = {"kind": "target", "id": work["id"]}
    again = await client.post("/api/todos/planned", headers=me, json=body)
    assert again.json()["id"] == todo["id"]


async def test_ticking_logs_progress_and_unticking_undoes_it(
    client: AsyncClient, me: Headers
) -> None:
    goal = await create_goal(client, me, **DSA)
    [todo] = await pick_all(client, me)
    share = todo["share"]["value"]

    ticked = await client.patch(f"/api/todos/{todo['id']}", headers=me, json={"done": True})
    assert ticked.json()["done"] is True
    progress = (await client.get(f"/api/goals/{goal['id']}", headers=me)).json()["progress"]
    assert progress["done"] == share

    await client.patch(f"/api/todos/{todo['id']}", headers=me, json={"done": False})
    progress = (await client.get(f"/api/goals/{goal['id']}", headers=me)).json()["progress"]
    assert progress["done"] == 0


async def test_unpicking_offers_it_again(client: AsyncClient, me: Headers) -> None:
    goal = await create_goal(client, me, **DSA)
    [work] = await offered(client, me)
    [todo] = await pick_all(client, me)
    assert (await client.delete(f"/api/todos/{todo['id']}", headers=me)).status_code == 204
    assert await todos(client, me) == []
    assert await offered(client, me) == [work]

    # Done work that's cleared away isn't offered again, and its progress stays.
    [todo] = await pick_all(client, me)
    await client.patch(f"/api/todos/{todo['id']}", headers=me, json={"done": True})
    assert (await client.delete(f"/api/todos/{todo['id']}", headers=me)).status_code == 204
    assert (await todos(client, me), await offered(client, me)) == ([], [])
    progress = (await client.get(f"/api/goals/{goal['id']}", headers=me)).json()["progress"]
    assert progress["done"] == todo["share"]["value"]


async def test_changing_a_target_only_changes_future_days(
    client: AsyncClient, me: Headers, today: list[date]
) -> None:
    goal = await create_goal(client, me, **DSA)
    [todays] = await pick_all(client, me)
    await client.patch(f"/api/goals/{goal['id']}", headers=me, json={"target_value": 120})

    # Today's to-do keeps the share it was made with ...
    [still] = await todos(client, me)
    assert still["share"]["value"] == todays["share"]["value"] == share_on(60, TODAY)
    # ... and tomorrow uses the new target.
    tomorrow = TODAY + timedelta(days=1)
    today[0] = tomorrow
    # (yesterday's unfinished to-do is also offered smaller: don't miss twice)
    [next_day] = [w for w in await offered(client, me, tomorrow) if not w["dont_miss_twice"]]
    assert next_day["share"]["value"] == share_on(120, tomorrow)


async def test_a_step_can_be_done_on_another_day(
    client: AsyncClient, me: Headers, new_user: NewUser
) -> None:
    week = await create_goal(client, me, title="Week", period="week", period_start="2026-12-14")
    added = await client.post(
        f"/api/goals/{week['id']}/steps",
        headers=me,
        json={"title": "Sketch it", "planned_date": "2026-12-20"},
    )
    step_id = added.json()["steps"][0]["id"]
    assert await offered(client, me) == []
    body = {"kind": "step", "id": step_id, "date": TODAY.isoformat()}
    other = await new_user()
    assert (await client.post("/api/todos/planned", headers=other, json=body)).status_code == 404
    made = await client.post("/api/todos/planned", headers=me, json=body)
    assert (made.json()["title"], made.json()["date"]) == ("Sketch it", TODAY.isoformat())
    assert await offered(client, me, TODAY + timedelta(days=1)) == []
    # Picked already, then moved: the same to-do goes along.
    body["date"] = "2026-12-20"
    moved = await client.post("/api/todos/planned", headers=me, json=body)
    assert (moved.json()["id"], moved.json()["date"]) == (made.json()["id"], "2026-12-20")
    assert await todos(client, me) == []


async def test_steps_and_day_goals_become_todos(client: AsyncClient, me: Headers) -> None:
    month = await create_goal(
        client, me, title="Ship planner v1", period="month", period_start="2026-12-01"
    )
    week = await create_goal(
        client,
        me,
        title="Calendar and reminders",
        period="week",
        period_start="2026-12-14",
        parent_id=month["id"],
        progress_mode="tasks",
    )
    step = {"title": "Finish the recurring-task form", "planned_date": TODAY.isoformat()}
    await client.post(f"/api/goals/{week['id']}/steps", headers=me, json=step)
    await create_goal(client, me, title="Inbox zero", period="day", period_start=TODAY.isoformat())

    items = {t["title"]: t for t in await pick_all(client, me)}
    assert set(items) == {"Finish the recurring-task form", "Inbox zero"}
    from_step = items["Finish the recurring-task form"]
    assert [g["title"] for g in from_step["chain"]] == ["Calendar and reminders", "Ship planner v1"]

    await client.patch(f"/api/todos/{from_step['id']}", headers=me, json={"done": True})
    week_now = (await client.get(f"/api/goals/{week['id']}", headers=me)).json()
    assert week_now["steps"][0]["done"] is True
    assert week_now["progress"]["percent"] == 100


async def test_ticking_a_step_ticks_its_todo(client: AsyncClient, me: Headers) -> None:
    week = await create_goal(
        client, me, title="Week", period="week", period_start="2026-12-14", progress_mode="tasks"
    )
    added = await client.post(
        f"/api/goals/{week['id']}/steps",
        headers=me,
        json={"title": "Step", "planned_date": TODAY.isoformat()},
    )
    step_id = added.json()["steps"][0]["id"]
    [todo] = await pick_all(client, me)
    await client.patch(f"/api/goals/{week['id']}/steps/{step_id}", headers=me, json={"done": True})
    assert (await todos(client, me))[0]["id"] == todo["id"]
    assert (await todos(client, me))[0]["done"] is True


async def test_deleting_a_goal_removes_its_unfinished_todos(
    client: AsyncClient, me: Headers
) -> None:
    goal = await create_goal(client, me, **DSA)
    assert len(await pick_all(client, me)) == 1
    assert (await client.delete(f"/api/goals/{goal['id']}", headers=me)).status_code == 204
    assert await todos(client, me) == []


# ---------- own to-dos ----------


async def test_own_todos(client: AsyncClient, me: Headers) -> None:
    late = await client.post("/api/todos", headers=me, json={"title": "Call Dadi", "time": "19:30"})
    assert late.status_code == 201
    pinned = await client.post(
        "/api/todos", headers=me, json={"title": "Order gift", "pinned": True}
    )
    early = await client.post("/api/todos", headers=me, json={"title": "Pay bill", "time": "09:00"})
    titles = [t["title"] for t in await todos(client, me)]
    assert titles == ["Order gift", "Pay bill", "Call Dadi"]  # pinned, then by time
    assert pinned.json()["source"] == "own"
    assert early.json()["date"] == TODAY.isoformat()


async def test_moving_to_tomorrow_remembers_where_it_came_from(
    client: AsyncClient, me: Headers
) -> None:
    todo = (await client.post("/api/todos", headers=me, json={"title": "Read"})).json()
    tomorrow = (TODAY + timedelta(days=1)).isoformat()
    moved = await client.patch(f"/api/todos/{todo['id']}", headers=me, json={"date": tomorrow})
    assert moved.json()["moved_from_date"] == TODAY.isoformat()
    assert await todos(client, me) == []
    assert len(await todos(client, me, TODAY + timedelta(days=1))) == 1
    assert moved.json()["times_moved"] == 1


async def test_putting_off_is_counted_but_bringing_forward_is_not(
    client: AsyncClient, me: Headers
) -> None:
    todo = (await client.post("/api/todos", headers=me, json={"title": "Taxes"})).json()
    url = f"/api/todos/{todo['id']}"
    for days in (1, 2, 3):
        moved = await client.patch(
            url, headers=me, json={"date": (TODAY + timedelta(days=days)).isoformat()}
        )
    assert moved.json()["times_moved"] == 3  # the "Moved 3 times" chip shows from here
    back = await client.patch(url, headers=me, json={"date": TODAY.isoformat()})
    assert back.json()["times_moved"] == 3


async def test_own_todo_delete_and_validation(
    client: AsyncClient, me: Headers, new_user: NewUser
) -> None:
    todo = (await client.post("/api/todos", headers=me, json={"title": "Temp"})).json()
    other = await new_user()
    assert (await client.delete(f"/api/todos/{todo['id']}", headers=other)).status_code == 404
    assert (
        await client.patch(f"/api/todos/{todo['id']}", headers=me, json={"title": None})
    ).status_code == 422
    assert (await client.post("/api/todos", headers=me, json={"title": "   "})).status_code == 422
    assert (await client.delete(f"/api/todos/{todo['id']}", headers=me)).status_code == 204
    assert await todos(client, me) == []


# ---------- quick add, inbox, search ----------


async def test_quick_add_preview_saves_nothing(client: AsyncClient, me: Headers) -> None:
    response = await client.post(
        "/api/quick-add/parse", headers=me, json={"text": "Call Rahul 7pm"}
    )
    assert response.json()["kind"] == "todo"
    assert response.json()["saves_as"] == "todo"
    assert await todos(client, me) == []


async def test_quick_add_saves_todos_and_parks_the_rest(client: AsyncClient, me: Headers) -> None:
    saved = await client.post("/api/quick-add", headers=me, json={"text": "Call Rahul 7pm"})
    assert saved.json()["saved_as"] == "todo"
    [todo] = await todos(client, me)
    assert (todo["title"], todo["time"]) == ("Call Rahul", "19:00:00")

    habit = await client.post(
        "/api/quick-add", headers=me, json={"text": "Gym every Mon Wed Fri 7am"}
    )
    assert habit.json()["saved_as"] == "habit"
    [gym] = (await client.get("/api/habits", headers=me)).json()["habits"]
    assert (gym["name"], gym["frequency"], gym["weekdays"]) == ("Gym", "weekdays", [1, 3, 5])

    idea = await client.post(
        "/api/quick-add", headers=me, json={"text": "Look into a standing desk"}
    )
    assert idea.json()["saved_as"] == "inbox"
    inbox = (await client.get("/api/inbox", headers=me)).json()
    assert [i["text"] for i in inbox] == ["Look into a standing desk"]
    assert inbox[0]["source"] == "quick_add"


async def test_inbox(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    item = (await client.post("/api/inbox", headers=me, json={"text": "Idea"})).json()
    other = await new_user()
    assert (await client.get("/api/inbox", headers=other)).json() == []
    assert (await client.delete(f"/api/inbox/{item['id']}", headers=other)).status_code == 404
    assert (await client.delete(f"/api/inbox/{item['id']}", headers=me)).status_code == 204
    assert (await client.get("/api/inbox", headers=me)).json() == []


async def test_search(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    await create_goal(client, me, **DSA)
    await client.post("/api/todos", headers=me, json={"title": "Revise DSA graphs"})
    await client.post("/api/inbox", headers=me, json={"text": "dsa_100% sheet"})
    hits = (await client.get("/api/search", headers=me, params={"q": "dsa"})).json()
    assert [h["kind"] for h in hits] == ["goal", "todo", "inbox"]
    # LIKE wildcards are matched literally.
    literal = (await client.get("/api/search", headers=me, params={"q": "_100%"})).json()
    assert [h["kind"] for h in literal] == ["inbox"]
    assert (
        await client.get("/api/search", headers=await new_user(), params={"q": "dsa"})
    ).json() == []


async def test_every_goal_offers_its_work(client: AsyncClient, me: Headers) -> None:
    """Several targets and steps on one day are all offered, and picked one by one."""
    for title, total in (("60 DSA problems", 60), ("Save", 10000)):
        await create_goal(
            client,
            me,
            title=title,
            period="month",
            period_start="2026-12-01",
            progress_mode="target",
            target_value=total,
        )
    week = await create_goal(client, me, title="Week", period="week", period_start="2026-12-14")
    for title in ("Step one", "Step two"):
        await client.post(
            f"/api/goals/{week['id']}/steps",
            headers=me,
            json={"title": title, "planned_date": str(TODAY)},
        )
    work = await offered(client, me)
    assert sorted(w["title"] for w in work) == ["60 DSA problems", "Save", "Step one", "Step two"]
    body = {"kind": work[0]["kind"], "id": work[0]["id"]}
    await client.post("/api/todos/planned", headers=me, json=body)
    assert [t["title"] for t in await todos(client, me)] == [work[0]["title"]]
    assert len(await offered(client, me)) == 3


async def test_a_todos_time_and_its_block_stay_the_same(client: AsyncClient, me: Headers) -> None:
    """Plan my day gives a to-do a block; the timeline must never show it at two times."""

    async def send(method: str, url: str, **body: Any) -> Any:
        response = await client.request(method, url, headers=me, json=body or None)
        assert response.status_code < 300, response.text
        return response.json() if response.content else None

    async def block() -> Any:
        found = await send("GET", f"/api/time-blocks?date={TODAY}")
        return (found[0]["start_time"], found[0]["end_time"]) if found else None

    todo = await send("POST", "/api/todos", title="Graphs", est_minutes=30)
    url = f"/api/todos/{todo['id']}"
    slot = {"title": "Graphs", "start_time": "10:00", "end_time": "11:30", "todo_id": todo["id"]}
    planned = await send("POST", "/api/time-blocks", **slot)

    await send("PATCH", url, notes="Trees first")
    assert await block() == ("10:00:00", "11:30:00")
    await send("PATCH", url, time="15:00", est_minutes=45)
    assert await block() == ("15:00:00", "15:45:00")
    await send("PATCH", url, est_minutes=60)
    assert await block() == ("15:00:00", "16:00:00")
    await send("PATCH", url, time="23:59")
    assert await block() == ("23:58:00", "23:59:00")

    # Dragging the block moves the to-do's time, and so its reminder.
    moved = {"start_time": "17:00", "end_time": "18:00"}
    await send("PATCH", f"/api/time-blocks/{planned['id']}", **moved)
    [now] = await todos(client, me)
    assert now["time"] == "17:00:00"

    await send("PATCH", url, time=None, title="Graphs")
    assert await block() is None
    # Deleting a block takes the time with it.
    await send("PATCH", url, time="09:00")
    other = await send("POST", "/api/time-blocks", **slot)
    await send("DELETE", f"/api/time-blocks/{other['id']}")
    [now] = await todos(client, me)
    assert now["time"] is None
