"""Manifestation: free-written manifestations and the daily 3-6-9."""

import datetime as dt
from zoneinfo import ZoneInfo

import pytest
from httpx import AsyncClient

from app.core import db
from app.manifest import hooks
from app.manifest.models import ManifestDayRow
from tests.conftest import TODAY, Headers, NewUser
from tests.test_nudges import run
from tests.test_reminders import user_id

pytestmark = pytest.mark.anyio
DAY = f"/api/manifest/days/{TODAY.isoformat()}"
IST = ZoneInfo("Asia/Kolkata")


@pytest.fixture
async def me(new_user: NewUser, client: AsyncClient) -> Headers:
    headers = await new_user()
    await client.get("/api/me", headers=headers)  # the app makes the profile on first open
    return headers


ALL = {"morning": ["I am calm"] * 3, "afternoon": ["I am calm"] * 6, "evening": ["I am calm"] * 9}


async def test_write_edit_mark_and_delete_manifestations(
    client: AsyncClient, me: Headers, new_user: NewUser
) -> None:
    first = await client.post(
        "/api/manifest/entries", headers=me, json={"body": "  A home by the sea  "}
    )
    assert first.status_code == 201 and first.json()["body"] == "A home by the sea"
    second = (
        await client.post(
            "/api/manifest/entries", headers=me, json={"body": "An offer at a product company"}
        )
    ).json()
    listed = (await client.get("/api/manifest/entries", headers=me)).json()
    assert [e["body"] for e in listed] == ["An offer at a product company", "A home by the sea"]

    url = f"/api/manifest/entries/{second['id']}"
    came_true = (await client.patch(url, headers=me, json={"manifested": True})).json()
    assert came_true["manifested_at"] is not None
    edited = (
        await client.patch(url, headers=me, json={"body": "An offer at a great company"})
    ).json()
    assert edited["manifested_at"] == came_true["manifested_at"]  # editing keeps it
    assert (await client.patch(url, headers=me, json={"manifested": False})).json()[
        "manifested_at"
    ] is None

    for bad in ({"body": "   "}, {"body": "x" * 4001}):
        assert (await client.post("/api/manifest/entries", headers=me, json=bad)).status_code == 422
    other = await new_user()
    assert (await client.patch(url, headers=other, json={"manifested": True})).status_code == 404
    assert (await client.get("/api/manifest/entries", headers=other)).json() == []
    assert (await client.delete(url, headers=other)).status_code == 404
    assert (await client.delete(url, headers=me)).status_code == 204
    assert len((await client.get("/api/manifest/entries", headers=me)).json()) == 1


async def test_three_six_nine_counts_lines_and_keeps_places(
    client: AsyncClient, me: Headers
) -> None:
    empty = (await client.get("/api/manifest", headers=me)).json()
    assert empty["today"] == {
        "date": TODAY.isoformat(),
        "affirmation": "",
        "morning": [],
        "afternoon": [],
        "evening": [],
        "written": 0,
        "complete": False,
        "editable": True,
    }
    assert empty["streak"] == 0 and len(empty["recent"]) == 14

    day = (
        await client.put(
            DAY,
            headers=me,
            json={"affirmation": " I am calm ", "morning": ["I am calm", "", "I am calm "]},
        )
    ).json()
    assert day["affirmation"] == "I am calm"
    assert day["morning"] == ["I am calm", "", "I am calm"]  # line 2 not written yet
    assert day["written"] == 2
    day = (
        await client.put(DAY, headers=me, json={"afternoon": ["I am calm"] * 2 + ["", ""]})
    ).json()
    assert day["morning"] == ["I am calm", "", "I am calm"]  # untouched
    assert day["afternoon"] == ["I am calm", "I am calm"]  # trailing blanks dropped
    assert day["written"] == 4

    for bad in (
        {"morning": ["x"] * 4},
        {"afternoon": ["x"] * 7},
        {"evening": ["x"] * 10},
        {"morning": ["x" * 301]},
    ):
        assert (await client.put(DAY, headers=me, json=bad)).status_code == 422
    yesterday = f"/api/manifest/days/{(TODAY - dt.timedelta(days=1)).isoformat()}"
    assert (
        await client.put(yesterday, headers=me, json={"affirmation": "late"})
    ).status_code == 422
    past = (await client.get(yesterday, headers=me)).json()
    assert past["editable"] is False and past["written"] == 0


async def test_manifestations_keep_my_order(
    client: AsyncClient, me: Headers, new_user: NewUser
) -> None:
    async def add(body: str, who: Headers = me) -> str:
        made = await client.post("/api/manifest/entries", headers=who, json={"body": body})
        return str(made.json()["id"])

    async def listed() -> list[str]:
        rows = (await client.get("/api/manifest/entries", headers=me)).json()
        return [r["body"] for r in rows]

    a, b, c = [await add(x) for x in "abc"]
    assert await listed() == ["c", "b", "a"]
    url = "/api/manifest/entries/order"
    moved = await client.put(url, headers=me, json={"ids": [a, c, b]})
    assert moved.status_code == 200, moved.text
    assert [r["body"] for r in moved.json()] == ["a", "c", "b"] == await listed()
    # A new one goes on top; the rest keep my order, also after an edit.
    await add("d")
    await add("e")
    await client.patch(f"/api/manifest/entries/{c}", headers=me, json={"manifested": True})
    assert await listed() == ["e", "d", "a", "c", "b"]
    # Ids left out keep their order after the given ones; unknown and others' ids do nothing.
    other = await new_user()
    theirs = await add("x", other)
    await client.put(url, headers=me, json={"ids": [theirs, b]})
    assert await listed() == ["b", "e", "d", "a", "c"]
    await client.put(url, headers=other, json={"ids": [c, b]})
    assert await listed() == ["b", "e", "d", "a", "c"]


async def test_all_eighteen_lines_complete_the_day_and_build_a_streak(
    client: AsyncClient, me: Headers
) -> None:
    async with db.get_sessionmaker()() as session, session.begin():
        for back in (1, 2, 4):  # a gap three days ago
            session.add(
                ManifestDayRow(
                    user_id=user_id(me),
                    day=TODAY - dt.timedelta(days=back),
                    affirmation="I am calm",
                    **ALL,
                )
            )
    before = (await client.get("/api/manifest", headers=me)).json()
    assert before["streak"] == 2  # today still open doesn't break it
    assert before["recent"][-2]["written"] == 18 and before["recent"][-1]["written"] == 0
    day = (await client.put(DAY, headers=me, json=ALL)).json()
    assert day["complete"] and day["written"] == 18
    after = (await client.get("/api/manifest", headers=me)).json()
    assert (after["streak"], after["best_streak"]) == (3, 3)


async def test_three_six_nine_reminders_only_for_open_sessions(
    client: AsyncClient, new_user: NewUser
) -> None:
    me = await new_user()
    day = dt.date(2026, 12, 28)
    morning = dt.datetime.combine(day, dt.time(7, 31), IST)  # wake-up 7:00 + 30 minutes
    assert await run(me, client, hooks.three_six_nine, morning) == []  # never tried it: no nagging
    async with db.get_sessionmaker()() as session, session.begin():
        session.add(
            ManifestDayRow(
                user_id=user_id(me), day=day, affirmation="I am calm", morning=["I am calm"] * 3
            )
        )
    assert await run(me, client, hooks.three_six_nine, morning) == []  # morning is done
    [due] = await run(
        me, client, hooks.three_six_nine, dt.datetime.combine(day, dt.time(14, 2), IST)
    )
    assert (due.title, due.body, due.url) == (
        "3-6-9 · Afternoon",
        "Write today's line 6 times: “I am calm”",
        "/manifest",
    )
    [evening] = await run(
        me, client, hooks.three_six_nine, dt.datetime.combine(day, dt.time(19, 1), IST)
    )
    assert evening.title == "3-6-9 · Evening"


async def test_a_complete_3_6_9_ticks_its_habit(client: AsyncClient, me: Headers) -> None:
    habit = (
        await client.post("/api/habits", headers=me, json={"name": "3-6-9", "source": "manifest"})
    ).json()

    async def done() -> bool:
        [h] = (await client.get("/api/habits", headers=me)).json()["habits"]
        assert h["id"] == habit["id"]
        return bool(h["done_today"])

    await client.put(DAY, headers=me, json={"affirmation": "I am calm", **ALL})
    assert await done() is True
    short = {**ALL, "evening": ["I am calm"] * 8}
    await client.put(DAY, headers=me, json=short)
    assert await done() is False  # unticked again when a line is cleared


async def test_manifestations_show_in_search(
    client: AsyncClient, me: Headers, new_user: NewUser
) -> None:
    entry = (
        await client.post("/api/manifest/entries", headers=me, json={"body": "A flat by the sea"})
    ).json()
    hits = (await client.get("/api/search", headers=me, params={"q": "by the sea"})).json()
    assert [(h["kind"], h["id"]) for h in hits if h["kind"] == "manifest"] == [
        ("manifest", entry["id"])
    ]
    others = (
        await client.get("/api/search", headers=await new_user(), params={"q": "by the sea"})
    ).json()
    assert not any(h["kind"] == "manifest" for h in others)
