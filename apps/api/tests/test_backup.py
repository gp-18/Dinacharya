import json
from typing import Any
from uuid import uuid4

import pytest
from httpx import AsyncClient

from tests.conftest import TODAY, Headers, NewUser
from tests.test_goals_todos import DSA, create_goal


async def call(
    client: AsyncClient, me: Headers, method: str, path: str, body: Any = None, code: int = 200
) -> Any:
    res = await client.request(method, path, json=body, headers=me)
    assert res.status_code == code, res.text
    return res.json() if res.content else None


async def upload(client: AsyncClient, me: Headers, data: bytes, code: int = 200) -> Any:
    res = await client.post(
        "/api/backup/import", files={"file": ("backup.json", data, "application/json")}, headers=me
    )
    assert res.status_code == code, res.text
    return res.json()


async def fill(client: AsyncClient, me: Headers) -> None:
    goal = await create_goal(client, me, **DSA)
    await call(client, me, "POST", "/api/todos", {"title": "Call Dadi", "goal_id": goal["id"]}, 201)
    account = await call(client, me, "POST", "/api/money/accounts", {"name": "Bank"}, 201)
    cats = await call(client, me, "GET", "/api/money/categories")
    food = next(c["id"] for c in cats if c["name"] == "Food")
    entry = {
        "kind": "expense",
        "amount": 340.5,
        "account_id": account["id"],
        "category_id": food,
        "date": str(TODAY),
    }
    await call(client, me, "POST", "/api/money/entries", entry, 201)
    parent = await call(client, me, "POST", "/api/notes", {"title": "Work"}, 201)
    await call(client, me, "POST", "/api/notes", {"title": "Ideas", "parent_id": parent["id"]}, 201)
    habit = await call(client, me, "POST", "/api/habits", {"name": "Read"}, 201)
    await call(
        client, me, "PUT", f"/api/habits/{habit['id']}/check", {"date": str(TODAY), "count": 1}
    )
    await call(client, me, "PUT", "/api/me", {**(await settings(client, me)), "city": "Pune"})


async def settings(client: AsyncClient, me: Headers) -> dict[str, Any]:
    profile = await call(client, me, "GET", "/api/me")
    return {k: v for k, v in profile.items() if k not in {"id", "created_at", "updated_at"}}


async def snapshot(client: AsyncClient, me: Headers) -> dict[str, Any]:
    todos = await call(client, me, "GET", "/api/todos", None)
    entries = await call(client, me, "GET", "/api/money/entries")
    tree = await call(client, me, "GET", "/api/notes/tree")
    habits = await call(client, me, "GET", "/api/habits")
    return {"todos": todos, "entries": entries, "tree": tree, "habits": habits}


@pytest.mark.anyio
async def test_export_and_import_into_another_account(
    client: AsyncClient, new_user: NewUser
) -> None:
    me, other = await new_user(), await new_user()
    await fill(client, me)

    res = await client.get("/api/backup/export", headers=me)
    assert res.status_code == 200
    assert res.headers["content-disposition"] == f'attachment; filename="dinacharya-{TODAY}.json"'
    backup = res.json()
    assert backup["app"] == "dinacharya" and backup["version"] == 1
    tables = backup["tables"]
    assert [g["title"] for g in tables["goals"]] == ["60 DSA problems"]
    assert tables["transactions"][0]["amount"] == "340.50"
    assert "search" not in tables["pages"][0]  # generated column
    assert "push_subscriptions" not in tables and "notification_log" not in tables

    # Into a second account on the same database: every id clashes with mine, so
    # rows get fresh ids and references follow them.
    result = await upload(client, other, res.content)
    assert result["skipped"] == 0
    assert result["added"]["goals"] == 1 and result["added"]["transactions"] == 1
    assert result["added"]["pages"] == 2 and result["added"]["habit_logs"] == 1
    assert (await call(client, other, "GET", "/api/me"))["city"] == "Pune"

    mine, theirs = await snapshot(client, me), await snapshot(client, other)
    goal = await call(client, other, "GET", "/api/goals")
    their_goal_ids = json.dumps(goal)
    call_dadi = next(t for t in theirs["todos"]["items"] if t["title"] == "Call Dadi")
    assert call_dadi["goal_id"] in their_goal_ids
    assert call_dadi["id"] not in {t["id"] for t in mine["todos"]["items"]}
    work, ideas = theirs["tree"]
    assert (work["title"], ideas["title"], ideas["parent_id"]) == ("Work", "Ideas", work["id"])
    assert work["id"] not in {p["id"] for p in mine["tree"]}
    assert float(theirs["entries"]["items"][0]["amount"]) == 340.5
    [read] = theirs["habits"]["habits"]
    assert read["done_today"]
    # My own data is untouched.
    assert len(mine["todos"]["items"]) == len(theirs["todos"]["items"])

    # A crafted file can't hang rows off someone else's data.
    sneaky = {
        "app": "dinacharya",
        "version": 1,
        "tables": {
            "todos": [
                {
                    "id": "5b0c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d",
                    "title": "Peek",
                    "date": str(TODAY),
                    "source": "own",
                    "goal_id": tables["goals"][0]["id"],  # my goal, not theirs
                }
            ]
        },
    }
    assert await upload(client, other, json.dumps(sneaky).encode()) == {"added": {}, "skipped": 1}

    # Importing the same file again adds nothing.
    again = await upload(client, me, res.content)
    assert (
        again["added"].get("goals") is None
        and sum(n for t, n in again["added"].items() if t != "profiles") == 0
    )


@pytest.mark.anyio
async def test_import_refuses_other_files(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    await upload(client, me, b"not json", 422)
    await upload(client, me, json.dumps({"app": "other", "tables": {}}).encode(), 422)
    newer = {"app": "dinacharya", "version": 99, "tables": {}}
    await upload(client, me, json.dumps(newer).encode(), 422)
    # Unknown tables and columns are ignored; unreadable rows are skipped.
    odd = {
        "app": "dinacharya",
        "version": 1,
        "tables": {
            "nope": [{"id": "x"}],
            "goals": [{"id": "not-a-uuid", "title": "x"}],
            "inbox_items": [
                {
                    "id": "7f1d9a52-1111-4a5e-9a5e-1d9a527f1d9a",
                    "text": "From a backup",
                    "source": "typed",
                    "captured_at": "2026-12-18T10:00:00+00:00",
                    "colour": "blue",
                    "user_id": "00000000-0000-0000-0000-000000000000",
                }
            ],
        },
    }
    result = await upload(client, me, json.dumps(odd).encode())
    assert result == {"added": {"inbox_items": 1}, "skipped": 1}
    assert [i["text"] for i in await call(client, me, "GET", "/api/inbox")] == ["From a backup"]


@pytest.mark.anyio
async def test_a_backup_with_monday_weeks_moves_to_sunday(
    client: AsyncClient, new_user: NewUser
) -> None:
    me = await new_user()
    week, month = str(uuid4()), str(uuid4())
    goal = {"title": "G", "progress_mode": "target", "target_value": "7", "status": "active"}
    target = {"goal_id": week, "target_value": "7"}
    old = {
        "app": "dinacharya",
        "version": 1,
        "tables": {
            "goals": [
                {**goal, "id": month, "period": "month", "period_start": "2027-02-01"},
                {**goal, "id": week, "period": "week", "period_start": "2026-12-14"},
            ],
            "goal_targets": [
                {**target, "id": str(uuid4()), "level": "week", "date": "2026-12-14"},
                {**target, "id": str(uuid4()), "level": "day", "date": "2026-12-14"},
                {
                    **target,
                    "id": str(uuid4()),
                    "goal_id": month,
                    "level": "week",
                    "date": "2027-02-01",
                },
            ],
            "meal_plans": [
                {
                    "id": str(uuid4()),
                    "week_start": "2026-12-14",
                    "day": day,
                    "meal": "lunch",
                    "dish": dish,
                    "ingredients": [],
                }
                for day, dish in ((1, "Monday's"), (7, "Sunday's"))
            ],
            "savings_challenges": [{"id": str(uuid4()), "start_date": "2026-12-14"}],
        },
    }
    result = await upload(client, me, json.dumps(old).encode())
    assert result["skipped"] == 0
    tables = (await call(client, me, "GET", "/api/backup/export"))["tables"]
    starts = {g["id"]: g["period_start"] for g in tables["goals"]}
    assert starts == {month: "2027-02-01", week: "2026-12-13"}
    targets = {(t["level"], t["date"]) for t in tables["goal_targets"]}
    assert targets == {("week", "2026-12-13"), ("day", "2026-12-14")}
    # Each meal keeps its date: Monday the 14th and Sunday the 20th.
    meals = {m["dish"]: m["week_start"] for m in tables["meal_plans"]}
    assert meals == {"Monday's": "2026-12-13", "Sunday's": "2026-12-20"}
    assert tables["savings_challenges"][0]["start_date"] == "2026-12-13"
