"""Phase 10: Interview prep, Family, Library and their links (SPEC 3.7, 3.13, 4)."""

from datetime import date, timedelta
from typing import Any
from uuid import uuid4

import pytest
from httpx import AsyncClient

from app.core import streaks
from app.family import rules
from app.prep import revision
from tests.conftest import TODAY, Headers, NewUser

D = timedelta


def day(n: int) -> date:
    return TODAY - D(days=n)


async def call(
    client: AsyncClient, me: Headers, method: str, path: str, body: Any = None, code: int = 200
) -> Any:
    res = await client.request(method, path, json=body, headers=me)
    assert res.status_code == code, res.text
    return res.json() if res.content else None


# ---------- pure ----------


def test_spaced_revision_schedule() -> None:
    assert revision.first_due(TODAY) == TODAY + D(days=1)
    # On time, the reviews land 1, 3, 7 and 21 days after solving.
    solved = TODAY
    due = revision.first_due(solved)
    rounds = [due]
    r = 1
    while (nxt := revision.next_review(r, False, due)) is not None:
        r, due = nxt
        rounds.append(due)
    assert [(d - solved).days for d in rounds] == [1, 3, 7, 21]
    assert revision.next_review(3, True, TODAY) == (1, TODAY + D(days=1))
    assert revision.label(2) == "Day 3"


def test_streaks() -> None:
    days = {TODAY, day(1), day(2), day(5), day(6), day(7), day(8)}
    assert streaks.current(days, TODAY) == 3
    assert streaks.current(days - {TODAY}, TODAY) == 2
    assert streaks.best(days) == 4
    assert streaks.best([]) == 0


def test_chore_turns_and_due_days() -> None:
    a, b, c = uuid4(), uuid4(), uuid4()
    # TODAY is a Saturday; weekly turns change on Mondays.
    t = rules.turn([a, b, c], "week", day(5), TODAY)  # started this Monday
    assert (t.person, t.next, t.starts) == (a, b, day(5))
    t = rules.turn([a, b, c], "week", day(12), TODAY)  # last Monday
    assert (t.person, t.next) == (b, c)
    assert rules.turn([a, b], "day", day(3), TODAY).person == b
    assert rules.turn([], "week", TODAY, TODAY).person is None
    assert rules.due(None, 3, TODAY) == TODAY
    assert rules.days_until(rules.due(day(4), 3, TODAY), TODAY) == -1


# ---------- prep ----------


@pytest.mark.anyio
async def test_prep_tracks_revision_and_notes(client: AsyncClient, new_user: NewUser) -> None:
    me, other = await new_user(), await new_user()
    csv = (
        "Title,Pattern,Link,Difficulty\n"
        "Two sum,Arrays and hashing,https://example.com/1,Easy\n"
        "Valid anagram,Arrays and hashing,,easy\n"
        "Longest window,Sliding window,javascript:alert(1),Medium\n"
        "two SUM,Arrays and hashing,,\n"
    )
    res = await client.post(
        "/api/prep/import", files={"file": ("p.csv", csv, "text/csv")}, headers=me
    )
    assert res.status_code == 200, res.text
    assert res.json() == {"added": 3, "skipped": 1}

    board = await call(client, me, "POST", "/api/prep/starter")
    tracks = {t["track"]: t for t in board["tracks"]}
    assert tracks["dsa"]["total"] == 3
    assert tracks["hld"]["total"] > 10 and tracks["core"]["total"] > 10
    window = next(i for i in board["items"] if i["title"] == "Longest window")
    assert window["url"] is None  # only http(s) links survive
    assert len(board["today"]["dsa"]) == 2  # dsa_per_day defaults to 2
    assert board["today"]["hld"]["track"] == "hld"

    two_sum = next(i for i in board["items"] if i["title"] == "Two sum")
    done = await call(client, me, "PATCH", f"/api/prep/items/{two_sum['id']}", {"status": "done"})
    assert done["solved_on"] == TODAY.isoformat()
    board = await call(client, me, "GET", "/api/prep")
    assert board["revise"] == []  # due tomorrow
    assert board["streak"] == 1 and board["dsa_this_week"] == 1
    assert board["readiness"] == 0  # 1 of 150 DSA problems rounds down to 0%
    summary = await call(client, me, "GET", "/api/today")
    assert summary["countdown"]["readiness"] == 0
    assert board["today"]["dsa"][0]["title"] == "Two sum"  # solved today stays on the list
    groups = {g["name"]: g for g in board["groups"]}
    assert (groups["Arrays and hashing"]["done"], groups["Arrays and hashing"]["total"]) == (1, 2)
    await call(
        client, me, "POST", f"/api/prep/items/{two_sum['id']}/review", {"result": "solved"}, 422
    )

    # Undo clears the revision; mocks; privacy.
    await call(client, me, "PATCH", f"/api/prep/items/{two_sum['id']}", {"status": "todo"})
    mock = await call(
        client,
        me,
        "POST",
        "/api/prep/mocks",
        {"date": TODAY.isoformat(), "kind": "DSA with a friend", "score": 3},
        201,
    )
    await call(
        client,
        me,
        "POST",
        "/api/prep/mocks",
        {"date": (TODAY + D(days=1)).isoformat(), "kind": "Later", "score": 3},
        422,
    )
    assert (await call(client, other, "GET", "/api/prep"))["items"] == []
    await call(client, other, "DELETE", f"/api/prep/mocks/{mock['id']}", code=404)

    # A topic's notes page is made once, under "Interview prep".
    topic = next(i for i in board["items"] if i["track"] == "hld")
    first = await call(client, me, "POST", f"/api/prep/items/{topic['id']}/note")
    again = await call(client, me, "POST", f"/api/prep/items/{topic['id']}/note")
    assert first == again
    page = await call(client, me, "GET", f"/api/notes/{first['page_id']}")
    assert page["title"] == topic["title"]
    assert page["breadcrumbs"][0]["title"] == "Interview prep"


@pytest.mark.anyio
async def test_revisions_come_due(
    client: AsyncClient, new_user: NewUser, today: list[date]
) -> None:
    me = await new_user()
    item = await call(
        client, me, "POST", "/api/prep/items", {"track": "dsa", "title": "Daily temps"}, 201
    )
    await call(client, me, "PATCH", f"/api/prep/items/{item['id']}", {"status": "done"})
    today[0] = TODAY + D(days=1)
    board = await call(client, me, "GET", "/api/prep")
    assert [(r["title"], r["label"]) for r in board["revise"]] == [("Daily temps", "Day 1")]
    attention = (await call(client, me, "GET", "/api/today"))["attention"]
    assert any(a["title"] == "1 revision due" for a in attention)

    board = await call(
        client, me, "POST", f"/api/prep/items/{item['id']}/review", {"result": "struggled"}
    )
    assert board["revise"] == []
    today[0] = TODAY + D(days=2)
    board = await call(client, me, "GET", "/api/prep")
    assert board["revise"][0]["label"] == "Day 1" and board["revise"][0]["struggled_before"]
    board = await call(
        client, me, "POST", f"/api/prep/items/{item['id']}/review", {"result": "solved"}
    )
    cal = await call(
        client,
        me,
        "GET",
        f"/api/calendar?start={TODAY.isoformat()}&end={(TODAY + D(days=10)).isoformat()}",
    )
    revise = [c for c in cal if c["kind"] == "prep"]
    assert [c["date"] for c in revise] == [(TODAY + D(days=4)).isoformat()]  # day 2 + (3 - 1)


# ---------- family ----------


@pytest.mark.anyio
async def test_family(client: AsyncClient, new_user: NewUser) -> None:
    me, other = await new_user(), await new_user()
    parth = await call(
        client, me, "POST", "/api/family/people", {"name": "Parth", "household": True}, 201
    )
    riya = await call(
        client, me, "POST", "/api/family/people", {"name": "Riya", "household": True}, 201
    )
    rahul = await call(
        client, me, "POST", "/api/family/people", {"name": "Rahul", "keep_every_days": 14}, 201
    )
    assert rahul["contact_due_on"] == TODAY.isoformat()
    await call(client, me, "POST", "/api/family/people", {"name": "rahul "}, 422)
    await call(client, me, "PATCH", f"/api/family/people/{riya['id']}", {"name": "RAHUL"}, 422)

    chore = await call(
        client,
        me,
        "POST",
        "/api/family/chores",
        {"title": "Dishes after dinner", "member_ids": [parth["id"], riya["id"]]},
        201,
    )
    assert (chore["turn_id"], chore["next_id"], chore["done"]) == (parth["id"], riya["id"], False)
    chore = await call(client, me, "PUT", f"/api/family/chores/{chore['id']}/done", {"done": True})
    assert chore["done"]
    their = await call(client, other, "POST", "/api/family/people", {"name": "X"}, 201)
    await call(
        client,
        me,
        "POST",
        "/api/family/chores",
        {"title": "Bins", "member_ids": [their["id"]]},
        422,
    )

    # Lists, with groceries from the meal plan.
    monday = TODAY - D(days=TODAY.weekday())
    await call(
        client,
        me,
        "PUT",
        "/api/health/meals",
        {
            "week_start": monday.isoformat(),
            "day": 1,
            "meal": "lunch",
            "dish": "Dal rice",
            "ingredients": ["Dal", "Rice"],
        },
    )
    groceries = await call(client, me, "POST", "/api/family/lists", {"name": "Groceries"}, 201)
    lst = await call(
        client, me, "POST", f"/api/family/lists/{groceries['id']}/items", {"text": "rice"}
    )
    lst = await call(
        client,
        me,
        "POST",
        f"/api/family/lists/{groceries['id']}/from-meals",
        {"week_start": monday.isoformat()},
    )
    assert sorted(i["text"] for i in lst["items"]) == ["Dal", "rice"]
    rice = next(i for i in lst["items"] if i["text"] == "rice")
    lst = await call(client, me, "PATCH", f"/api/family/items/{rice['id']}", {"done": True})
    lst = await call(client, me, "POST", f"/api/family/lists/{groceries['id']}/clear-done")
    assert [i["text"] for i in lst["items"]] == ["Dal"]

    # Plants: due, watered, in Needs attention and on the calendar.
    plant = await call(
        client, me, "POST", "/api/family/plants", {"name": "Tulsi", "every_days": 2}, 201
    )
    assert plant["days_until"] == 0
    attention = (await call(client, me, "GET", "/api/today"))["attention"]
    assert any(a["title"] == "Water the Tulsi" for a in attention)
    plant = await call(client, me, "POST", f"/api/family/plants/{plant['id']}/water")
    assert plant["due_on"] == (TODAY + D(days=2)).isoformat()
    cal = await call(
        client,
        me,
        "GET",
        f"/api/calendar?start={TODAY.isoformat()}&end={(TODAY + D(days=5)).isoformat()}",
    )
    assert [c["date"] for c in cal if c["kind"] == "plant"] == [
        (TODAY + D(days=2)).isoformat(),
        (TODAY + D(days=4)).isoformat(),
    ]

    # Deleting someone drops them from rotations.
    await call(client, me, "DELETE", f"/api/family/people/{riya['id']}", code=204)
    board = await call(client, me, "GET", "/api/family")
    assert board["chores"][0]["member_ids"] == [parth["id"]]
    assert [p["name"] for p in board["people"]][:1] == ["Parth"]  # household first
    assert (await call(client, other, "GET", "/api/family"))["chores"] == []


# ---------- library ----------


@pytest.mark.anyio
async def test_library_and_reading_habit(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    habit = await call(
        client, me, "POST", "/api/habits", {"name": "Read 20 pages", "source": "reading"}, 201
    )
    book = await call(
        client,
        me,
        "POST",
        "/api/library/books",
        {
            "title": "Designing Data Apps",
            "author": "M. K.",
            "total_pages": 100,
            "status": "reading",
        },
        201,
    )
    assert book["started_on"] == TODAY.isoformat()
    book = await call(client, me, "POST", f"/api/library/books/{book['id']}/log", {"pages": 30})
    assert (book["current_page"], book["percent"]) == (30, 30)
    # 30 pages over 14 days is 2.1 a day: 70 left takes 34 days.
    assert book["finish_on"] == (TODAY + D(days=34)).isoformat()
    habits = await call(client, me, "GET", "/api/habits")
    assert next(h for h in habits["habits"] if h["id"] == habit["id"])["done_today"]

    await call(
        client,
        me,
        "POST",
        f"/api/library/books/{book['id']}/log",
        {"pages": 5, "date": (TODAY + D(days=1)).isoformat()},
        422,
    )
    book = await call(client, me, "POST", f"/api/library/books/{book['id']}/log", {"pages": 500})
    assert (book["status"], book["finished_on"]) == ("done", TODAY.isoformat())

    a = await call(client, me, "POST", "/api/library/books", {"title": "A", "total_pages": 10}, 201)
    b = await call(client, me, "POST", "/api/library/books", {"title": "B", "total_pages": 10}, 201)
    board = await call(client, me, "PUT", "/api/library/books/order", {"ids": [b["id"], a["id"]]})
    assert [x["title"] for x in board["up_next"]] == ["B", "A"]
    assert board["finished_this_year"] == 1
    assert (board["pages_today"], board["reading_streak"]) == (100, 1)

    board = await call(
        client,
        me,
        "POST",
        "/api/library/learning",
        {"topic": "System design", "minutes": 25, "title": "Rate limiters"},
    )
    board = await call(
        client,
        me,
        "POST",
        "/api/library/learning",
        {
            "topic": "system design",
            "minutes": 35,
            "title": "Consistent hashing",
            "date": day(1).isoformat(),
        },
    )
    assert [(t["name"], t["minutes"]) for t in board["topics"]] == [("System design", 60)]
    assert board["heatmap"][-1] == {"date": TODAY.isoformat(), "minutes": 25}
    assert len(board["heatmap"]) == 84
    assert board["learning_streak"] == 2

    progress = await call(client, me, "GET", f"/api/progress?period=day&date={TODAY.isoformat()}")
    reading = next(a for a in progress["areas"] if a["key"] == "reading")
    assert (reading["done"], reading["planned"]) == (100, 20)
