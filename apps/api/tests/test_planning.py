"""Phase 11: the productivity system (SPEC 3.14)."""

from datetime import date, timedelta
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient

from app.planning import maths
from app.prep.service import readiness_of
from app.todos.service import smaller
from tests.conftest import TODAY, Headers, NewUser, pick_all
from tests.test_goals_todos import DSA, create_goal, share_on, todos

D = timedelta
TOMORROW = TODAY + D(days=1)


async def call(
    client: AsyncClient, me: Headers, method: str, path: str, body: Any = None, code: int = 200
) -> Any:
    res = await client.request(method, path, json=body, headers=me)
    assert res.status_code == code, res.text
    return res.json() if res.content else None


# ---------- pure ----------


def test_free_slots_and_placing() -> None:
    busy = [(9 * 60, 10 * 60), (9 * 60 + 30, 11 * 60), (13 * 60, 14 * 60)]
    slots = maths.free_slots(busy, 8 * 60, 15 * 60)
    assert slots == [(480, 540), (660, 780), (840, 900)]
    assert maths.total(slots) == 60 + 120 + 60
    tasks = [maths.Task("a", 90, hard=True), maths.Task("b", 45), maths.Task("c", 200)]
    placed, left = maths.place(tasks, slots, best=(14 * 60, 16 * 60))
    # "a" doesn't fit the best window (only 60 free there), so it takes the first slot that fits.
    assert [(p.key, p.start, p.end) for p in placed] == [("b", 480, 525), ("a", 660, 750)]
    assert left == ["c"]
    placed, _ = maths.place([maths.Task("h", 50, hard=True)], slots, best=(14 * 60, 16 * 60))
    assert (placed[0].start, placed[0].end) == (840, 890)


def test_best_hours_accuracy_and_scale() -> None:
    assert maths.best_window({9: 50, 10: 75, 11: 25, 20: 100}) == 9
    assert maths.best_window({}) is None
    assert maths.accuracy([(30, 30), (60, 90)]) == round(90 * 100 / 120)
    assert maths.accuracy([]) is None
    assert maths.scale(100, 140, 3) == 1.4
    assert maths.scale(100, 105, 5) == 1.0  # close enough
    assert maths.scale(100, 200, 2) == 1.0  # too few samples
    assert maths.round_up(22) == 25 and maths.round_up(1) == 5


def test_smaller_share_and_readiness() -> None:
    assert smaller(Decimal(2)) == 1
    assert smaller(Decimal(3)) == 2
    assert smaller(Decimal("1.5")) == Decimal("0.75")
    assert readiness_of(0, 0, (0, 0), []) is None
    # 75/150 DSA, 12/24 topics, half of LLD, mocks averaging 4/5.
    assert readiness_of(75, 12, (5, 10), [4, 4]) == round(100 * (0.2 + 0.125 + 0.075 + 0.16))
    assert readiness_of(300, 48, (1, 1), [5]) == 100


# ---------- inbox ----------


@pytest.mark.anyio
async def test_sorting_the_inbox(client: AsyncClient, new_user: NewUser) -> None:
    me, other = await new_user(), await new_user()

    async def capture(text: str, source: str = "typed") -> str:
        return (
            await call(client, me, "POST", "/api/inbox", {"text": text, "source": source}, 201)
        )["id"]

    a = await capture("Book train seats")
    b = await capture("Idea: weekly summary\nsend it on Sundays", "focus_note")
    c = await capture("Spent 120 on parking")
    d = await capture("Read about Kafka")
    e = await capture("Old thought")
    listed = await call(client, me, "GET", "/api/inbox")
    assert {i["source"] for i in listed} == {"typed", "focus_note"}

    r = await call(client, me, "POST", f"/api/inbox/{a}/sort", {"to": "today"})
    assert r["to"] == "today" and r["id"]
    assert any(t["title"] == "Book train seats" for t in await todos(client, me))
    r = await call(client, me, "POST", f"/api/inbox/{b}/sort", {"to": "note"})
    page = await call(client, me, "GET", f"/api/notes/{r['id']}")
    assert page["title"] == "Idea: weekly summary"
    await call(client, me, "POST", f"/api/inbox/{d}/sort", {"to": "expense"}, 422)
    await call(client, me, "POST", f"/api/inbox/{c}/sort", {"to": "expense"}, 422)  # no account
    await call(client, me, "POST", "/api/money/accounts", {"name": "Bank"}, 201)
    r = await call(client, me, "POST", f"/api/inbox/{c}/sort", {"to": "expense"})
    assert r["id"]
    await call(client, me, "POST", f"/api/inbox/{d}/sort", {"to": "day"}, 422)
    await call(
        client, me, "POST", f"/api/inbox/{d}/sort", {"to": "day", "date": TOMORROW.isoformat()}
    )
    assert [t["title"] for t in await todos(client, me, TOMORROW)] == ["Read about Kafka"]
    await call(client, other, "POST", f"/api/inbox/{e}/sort", {"to": "deleted"}, 404)
    await call(client, me, "POST", f"/api/inbox/{e}/sort", {"to": "deleted"})
    assert await call(client, me, "GET", "/api/inbox") == []
    await call(client, me, "POST", f"/api/inbox/{e}/sort", {"to": "today"}, 404)


# ---------- don't miss twice ----------


@pytest.mark.anyio
async def test_dont_miss_twice(client: AsyncClient, new_user: NewUser, today: list[date]) -> None:
    me = await new_user()
    goal = await create_goal(client, me, **DSA)
    [missed] = await pick_all(client, me)  # today's share, picked and left undone
    today[0] = TOMORROW
    work = (await call(client, me, "GET", "/api/todos"))["planned"]
    assert [w["kind"] for w in work] == ["missed", "target"]
    assert work[0]["dont_miss_twice"]
    first = (await pick_all(client, me, TOMORROW))[0]
    assert first["dont_miss_twice"] and first["title"] == f"{missed['title']} (smaller version)"
    expected = smaller(Decimal(str(share_on(60, TODAY))))
    assert Decimal(str(first["share"]["value"])) == expected
    assert (await call(client, me, "GET", "/api/todos"))["planned"] == []  # offered once

    await call(client, me, "PATCH", f"/api/todos/{first['id']}", {"done": True})
    g = await call(client, me, "GET", f"/api/goals/{goal['id']}")
    assert Decimal(str(g["progress"]["done"])) == expected


# ---------- plan my day ----------


@pytest.mark.anyio
async def test_plan_my_day(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    day = TOMORROW.isoformat()  # a future day starts at 8:00, so free time doesn't follow the clock
    keep_ids = []
    for title, est in (("Deep work", 90), ("Call Dadi", 20), ("Tidy desk", 30)):
        t = await call(
            client, me, "POST", "/api/todos", {"title": title, "date": day, "est_minutes": est}, 201
        )
        keep_ids.append(t["id"])
    await call(
        client,
        me,
        "POST",
        "/api/time-blocks",
        {
            "title": "Lunch",
            "kind": "family",
            "date": day,
            "start_time": "08:00",
            "end_time": "09:00",
        },
        201,
    )
    inbox = await call(client, me, "POST", "/api/inbox", {"text": "Reply to Rahul"}, 201)

    draft = await call(client, me, "GET", f"/api/plan/day/{day}")
    assert draft["free_minutes"] == 13 * 60  # 8:00-22:00 minus the hour of lunch
    assert draft["capacity_minutes"] == round(13 * 60 * 0.7)
    keys = {c["title"]: c["key"] for c in draft["candidates"]}
    assert keys["Reply to Rahul"] == f"inbox:{inbox['id']}"
    assert {c["minutes"] for c in draft["candidates"] if c["title"] == "Call Dadi"} == {20}
    dadi = next(c for c in draft["candidates"] if c["title"] == "Call Dadi")
    assert (dadi["area"], dadi["scale"]) == ("Your own", 1.0)  # too few samples to scale

    await call(client, me, "PUT", f"/api/plan/day/{day}", {"top_three": ["inbox:x", "todo:y"]}, 422)
    result = await call(
        client,
        me,
        "PUT",
        f"/api/plan/day/{day}",
        {"top_three": [keys["Deep work"], keys["Reply to Rahul"]], "keep": [keys["Call Dadi"]]},
    )
    assert result["moved"] == 1  # Tidy desk goes to tomorrow
    assert [(p["title"], p["start_time"]) for p in result["placed"]] == [
        ("Deep work", "09:00:00"),
        ("Reply to Rahul", "10:30:00"),
        ("Call Dadi", "10:45:00"),
    ]
    planned = await todos(client, me, TOMORROW)
    assert {t["title"] for t in planned} == {"Deep work", "Call Dadi", "Reply to Rahul"}
    assert {t["title"] for t in planned if t["pinned"]} == {"Deep work", "Reply to Rahul"}
    later = await todos(client, me, TOMORROW + D(days=1))
    assert [(t["title"], t["moved_from_date"]) for t in later] == [("Tidy desk", day)]
    assert later[0]["times_moved"] == 1
    assert await call(client, me, "GET", "/api/inbox") == []
    again = await call(client, me, "GET", f"/api/plan/day/{day}")
    assert again["planned_at"]
    assert {c["title"] for c in again["candidates"] if c["starred"]} == {
        "Deep work",
        "Reply to Rahul",
    }
    # Planning again keeps the blocks already made and shows them.
    keys = {c["title"]: c["key"] for c in again["candidates"]}
    replan = await call(client, me, "PUT", f"/api/plan/day/{day}", {"keep": list(keys.values())})
    assert [p["title"] for p in replan["placed"]] == ["Deep work", "Reply to Rahul", "Call Dadi"]
    await call(client, me, "GET", f"/api/plan/day/{(TODAY - D(days=1)).isoformat()}", code=422)


@pytest.mark.anyio
async def test_plan_my_day_picks_goal_work(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    day = TOMORROW.isoformat()
    await create_goal(client, me, **DSA)
    await create_goal(client, me, **{**DSA, "title": "Sums"})
    draft = await call(client, me, "GET", f"/api/plan/day/{day}")
    work = {c["title"]: c for c in draft["candidates"]}
    assert {(c["kind"], c["picked"]) for c in work.values()} == {("goal", False)}
    keep = {"keep": [work["Sums"]["key"]]}
    result = await call(client, me, "PUT", f"/api/plan/day/{day}", keep)
    assert ([p["title"] for p in result["placed"]], result["moved"]) == (["Sums"], 0)
    # What wasn't picked is still only offered, that day and not the next one.
    assert [t["title"] for t in await todos(client, me, TOMORROW)] == ["Sums"]
    again = await call(client, me, "GET", f"/api/plan/day/{day}")
    assert {c["title"]: c["picked"] for c in again["candidates"]} == {
        "Sums": True,
        DSA["title"]: False,
    }
    assert await todos(client, me, TOMORROW + D(days=1)) == []


# ---------- close the day, insights ----------


@pytest.mark.anyio
async def test_close_the_day_and_insights(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    left = await call(client, me, "POST", "/api/todos", {"title": "Write tests"}, 201)
    done = await call(
        client, me, "POST", "/api/todos", {"title": "Ship it", "est_minutes": 30}, 201
    )
    await call(
        client,
        me,
        "POST",
        "/api/pomodoro/sessions",
        {
            "todo_id": done["id"],
            "started_at": f"{TODAY}T09:00:00+05:30",
            "ended_at": f"{TODAY}T09:45:00+05:30",
            "planned_min": 45,
        },
        201,
    )
    await call(client, me, "PATCH", f"/api/todos/{done['id']}", {"done": True})
    await call(
        client,
        me,
        "POST",
        "/api/time-blocks",
        {
            "title": "Standup",
            "kind": "focus",
            "date": TOMORROW.isoformat(),
            "start_time": "09:30",
            "end_time": "09:45",
        },
        201,
    )
    close = await call(client, me, "GET", f"/api/plan/close/{TODAY}")
    assert [t["title"] for t in close["unfinished"]] == ["Write tests"]
    assert close["tomorrow_first"] == {"title": "Standup", "time": "09:30:00"}
    assert close["journal_written"] is False
    r = await call(
        client, me, "POST", f"/api/plan/close/{TODAY}", {"move": [left["id"], done["id"]]}
    )
    assert r["moved"] == 1
    assert [t["title"] for t in await todos(client, me, TOMORROW)] == ["Write tests"]

    insights = await call(client, me, "GET", "/api/plan/insights")
    [area] = insights["estimates"]
    assert (area["area"], area["estimate"], area["actual"], area["diff_percent"]) == (
        "Your own",
        30,
        45,
        50,
    )
    assert insights["accuracy"] == round(30 * 100 / 45)
    assert {h["hour"]: h["minutes"] for h in insights["hours"]}[9] == 45
    assert insights["best_start_hour"] in (8, 9)


# ---------- weekly planning ----------


@pytest.mark.anyio
async def test_weekly_planning(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    goal = await create_goal(client, me, **DSA)
    await call(
        client, me, "POST", f"/api/goals/{goal['id']}/logs", {"value": 30, "date": "2026-12-10"}
    )
    await call(
        client, me, "PUT", f"/api/journal/day/{TODAY}", {"mood": 4, "good": "Shipped the calendar"}
    )

    draft = await call(client, me, "GET", "/api/plan/week")
    assert (draft["week_start"], draft["week_end"]) == ("2026-12-20", "2026-12-26")
    assert draft["review"]["start"] == "2026-12-13"
    assert draft["review"]["wins"] == ["Shipped the calendar"]
    assert draft["review"]["mood_word"] == "Good"
    [t] = draft["targets"]
    # 30 left over the two weeks from Sunday 20 December.
    assert (t["goal_week_start"], t["remaining"], t["weeks_left"], t["suggested"]) == (
        "2026-12-20",
        30,
        2,
        15,
    )

    saved = await call(
        client,
        me,
        "PUT",
        "/api/plan/week",
        {
            "lesson": "DSA before the phone",
            "days_off": [6, 7],
            "targets": [{"goal_id": goal["id"], "value": 24}],
        },
    )
    assert saved["locked_at"] and saved["days_off"] == [6, 7]
    assert saved["targets"][0]["current"] == 24
    plan = await call(client, me, "GET", f"/api/goals/{goal['id']}/breakdown")
    cells = {c["date"]: c["target"] for w in plan["weeks"] for c in w["days"]}
    assert not cells.get("2026-12-20") and not cells.get("2026-12-26")  # days off
    assert sum(v or 0 for d, v in cells.items() if "2026-12-20" <= d <= "2026-12-26") == 24
    await call(client, me, "PUT", "/api/plan/week", {"days_off": [1, 2, 3, 4, 5, 6, 7]}, 422)
    nxt = await call(client, me, "GET", "/api/plan/week?start=2026-12-27")
    assert nxt["review"]["last_lesson"] == "DSA before the phone"


@pytest.mark.anyio
async def test_the_week_in_review_and_carrying_it_over(
    client: AsyncClient, new_user: NewUser
) -> None:
    me, other = await new_user(), await new_user()

    async def todo(title: str, day: str) -> dict[str, Any]:
        made: dict[str, Any] = await call(
            client, me, "POST", "/api/todos", {"title": title, "date": day}, 201
        )
        return made

    done = await todo("Done one", "2026-12-15")
    await call(client, me, "PATCH", f"/api/todos/{done['id']}", {"done": True})
    slipped = await todo("Call the bank", "2026-12-14")
    for day in ("2026-12-15", "2026-12-16", "2026-12-17"):
        await call(client, me, "PATCH", f"/api/todos/{slipped['id']}", {"date": day})
    late = await todo("Fix the tap", "2026-12-16")
    await todo("Too old", "2026-11-01")
    await todo("Already there", "2026-12-21")
    habit = await call(client, me, "POST", "/api/habits", {"name": "Walk"}, 201)
    await call(
        client, me, "PUT", f"/api/habits/{habit['id']}/check", {"date": str(TODAY), "count": 1}
    )
    await call(client, me, "PUT", "/api/journal/day/2026-12-08", {"mood": 2})

    review = (await call(client, me, "GET", "/api/plan/week"))["review"]
    assert (review["todos_done"], review["todos_total"]) == (1, 3)
    assert [(t["title"], t["times_moved"]) for t in review["open_todos"]] == [
        ("Call the bank", 3),
        ("Fix the tap", 0),
    ]
    assert review["habits"] == [
        {"name": "Walk", "done": 1, "planned": 1, "streak": 1, "streak_unit": "d"}
    ]
    assert (review["mood_before"], review["focus_before_minutes"]) == (2, 0)

    ids = [slipped["id"], late["id"], done["id"]]
    theirs = await call(client, other, "POST", "/api/plan/week/carry", {"ids": ids})
    assert theirs["moved"] == 0
    r = await call(client, me, "POST", "/api/plan/week/carry", {"ids": ids, "days_off": [3]})
    assert r == {"moved": 2, "days": 2}
    # Monday has one already, Wednesday is off: Sunday and Tuesday are free.
    assert [t["title"] for t in await todos(client, me, date(2026, 12, 20))] == ["Call the bank"]
    assert [t["title"] for t in await todos(client, me, date(2026, 12, 22))] == ["Fix the tap"]
    assert (await call(client, me, "GET", "/api/plan/week"))["review"]["open_todos"] == []
    every_day = {"ids": ids, "days_off": [1, 2, 3, 4, 5, 6, 7]}
    await call(client, me, "POST", "/api/plan/week/carry", every_day, 422)
