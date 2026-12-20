from datetime import date, timedelta
from typing import Any

import pytest
from httpx import AsyncClient

from app.core import db
from tests.conftest import TODAY, Headers, NewUser

pytestmark = pytest.mark.anyio


async def started_on(client: AsyncClient, headers: Headers, day: date) -> None:
    """Pins the user's first day (the profile's creation) to `day`, noon in India."""
    profile = (await client.get("/api/me", headers=headers)).json()
    async with db.get_engine().begin() as conn:
        await conn.exec_driver_sql(
            "update profiles set created_at = $1::date + time '06:30' where id = $2",
            (day, profile["id"]),
        )


@pytest.fixture
async def me(client: AsyncClient, new_user: NewUser) -> Headers:
    headers = await new_user()
    await started_on(client, headers, TODAY - timedelta(days=10))
    return headers


async def test_today_summary(client: AsyncClient, me: Headers) -> None:
    body = (await client.get("/api/today", headers=me)).json()
    assert body["date"] == str(TODAY)
    assert body["sun"]["sunrise"] < body["sun"]["sunset"]
    assert [t["date"] for t in body["thoughts"]] == [
        str(TODAY - timedelta(days=i)) for i in range(5)
    ]
    assert len({t["text"] for t in body["thoughts"]}) == 5
    assert body["countdown"] == {"target_date": "2027-03-01", "days_left": 72, "readiness": None}
    assert body["attention"] == []


async def test_new_user_sees_only_days_since_starting(
    client: AsyncClient, new_user: NewUser
) -> None:
    headers = await new_user()
    await started_on(client, headers, TODAY - timedelta(days=1))
    thoughts = (await client.get("/api/today", headers=headers)).json()["thoughts"]
    assert [t["date"] for t in thoughts] == [str(TODAY), str(TODAY - timedelta(days=1))]


async def block(client: AsyncClient, headers: Headers, **body: Any) -> Any:
    response = await client.post(
        "/api/time-blocks",
        headers=headers,
        json={"title": "Deep work", "start_time": "09:00", "end_time": "10:30", **body},
    )
    assert response.status_code == 201, response.text
    return response.json()


async def test_time_blocks(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    lunch = await block(
        client, me, title="Lunch with family", kind="family", start_time="13:00", end_time="14:00"
    )
    focus = await block(client, me)
    assert focus["date"] == str(TODAY) and focus["kind"] == "focus"
    day = (await client.get("/api/time-blocks", headers=me)).json()
    assert [b["title"] for b in day] == ["Deep work", "Lunch with family"]

    moved = await client.patch(
        f"/api/time-blocks/{lunch['id']}",
        headers=me,
        json={"start_time": "12:30", "end_time": "13:15"},
    )
    assert moved.json()["start_time"] == "12:30:00"
    backwards = await client.patch(
        f"/api/time-blocks/{lunch['id']}", headers=me, json={"start_time": "14:00"}
    )
    assert backwards.status_code == 422
    bad = await client.post(
        "/api/time-blocks",
        headers=me,
        json={"title": "x", "start_time": "10:00", "end_time": "09:00"},
    )
    assert bad.status_code == 422

    other = await new_user()
    assert (await client.get("/api/time-blocks", headers=other)).json() == []
    assert (
        await client.delete(f"/api/time-blocks/{lunch['id']}", headers=other)
    ).status_code == 404
    assert (await client.delete(f"/api/time-blocks/{lunch['id']}", headers=me)).status_code == 204


async def test_shloka_of_the_day(client: AsyncClient, me: Headers) -> None:
    today = (await client.get("/api/gita", headers=me)).json()
    assert today["date"] == str(TODAY) and today["number"] == 11 and today["total"] == 700
    assert today["sanskrit"] and today["meaning_en"] and not today["read"]
    first = (await client.get("/api/gita", headers=me, params={"date": today["first_date"]})).json()
    assert first["number"] == 1 and (first["chapter"], first["verse"]) != (
        today["chapter"],
        today["verse"],
    )

    tomorrow = await client.get(
        "/api/gita", headers=me, params={"date": str(TODAY + timedelta(days=1))}
    )
    assert tomorrow.status_code == 422
    before = await client.get(
        "/api/gita", headers=me, params={"date": str(TODAY - timedelta(days=11))}
    )
    assert before.status_code == 422


async def test_mark_read_and_streak(client: AsyncClient, me: Headers) -> None:
    for back in (2, 1):
        day = str(TODAY - timedelta(days=back))
        assert (await client.post("/api/gita/read", headers=me, json={"date": day})).json()["read"]
    marked = (await client.post("/api/gita/read", headers=me, json={"date": str(TODAY)})).json()
    assert marked["read"] and marked["streak"] == 3
    again = (await client.post("/api/gita/read", headers=me, json={"date": str(TODAY)})).json()
    assert again["streak"] == 3
    undone = await client.delete("/api/gita/read", headers=me, params={"date": str(TODAY)})
    assert not undone.json()["read"] and undone.json()["streak"] == 2
