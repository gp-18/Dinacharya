"""Year in review: the year's numbers, and the 31 December push."""

import datetime as dt
from zoneinfo import ZoneInfo

import pytest
from httpx import AsyncClient

from app.review import hooks
from tests.conftest import TODAY, Headers, NewUser
from tests.test_nudges import run

pytestmark = pytest.mark.anyio
IST = ZoneInfo("Asia/Kolkata")


@pytest.fixture
async def me(new_user: NewUser, client: AsyncClient) -> Headers:
    headers = await new_user()
    await client.get("/api/me", headers=headers)
    return headers


async def test_the_year_in_numbers(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    todo = (await client.post("/api/todos", headers=me, json={"title": "Ship v1"})).json()
    await client.patch(f"/api/todos/{todo['id']}", headers=me, json={"done": True})
    habit = (await client.post("/api/habits", headers=me, json={"name": "Walk"})).json()
    await client.put(
        f"/api/habits/{habit['id']}/check", headers=me, json={"date": str(TODAY), "count": 1}
    )
    await client.put(
        f"/api/journal/day/{TODAY}", headers=me, json={"mood": 5, "good": "\nShipped it\nand more"}
    )
    wish = (
        await client.post("/api/manifest/entries", headers=me, json={"body": "A calm home"})
    ).json()
    await client.patch(f"/api/manifest/entries/{wish['id']}", headers=me, json={"manifested": True})

    r = (await client.get("/api/review/year", headers=me)).json()
    assert (r["year"], r["complete"], r["todos_done"], r["habit_checkins"]) == (2026, False, 1, 1)
    assert r["top_habits"] == [{"name": "Walk", "count": 1}]
    assert (r["journal_entries"], r["average_mood"]) == (1, 5.0)
    assert r["best_days"] == [{"date": str(TODAY), "good": "Shipped it"}]
    assert [m["body"] for m in r["manifested"]] == ["A calm home"]

    last = (await client.get("/api/review/year?year=2025", headers=me)).json()
    assert (last["complete"], last["todos_done"], last["manifested"]) == (True, 0, [])
    assert (await client.get("/api/review/year?year=2027", headers=me)).status_code == 422
    other = (await client.get("/api/review/year", headers=await new_user())).json()
    assert other["todos_done"] == 0 and other["top_habits"] == []


async def test_the_push_comes_at_8_30_pm_on_31_december(
    client: AsyncClient, me: Headers, new_user: NewUser
) -> None:
    todo = (await client.post("/api/todos", headers=me, json={"title": "Ship v1"})).json()
    await client.patch(f"/api/todos/{todo['id']}", headers=me, json={"done": True})
    at = dt.datetime(2026, 12, 31, 20, 32, tzinfo=IST)
    [due] = await run(me, client, hooks.year_in_review, at)
    assert (due.title, due.body, due.url) == ("Your 2026 in Dinacharya", "1 to-do done", "/review")
    assert await run(me, client, hooks.year_in_review, at - dt.timedelta(days=1)) == []
    assert await run(await new_user(), client, hooks.year_in_review, at) == []  # nothing to say
