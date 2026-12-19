from datetime import date
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient

from app.goals.breakdown import breakdown, day_status, week_status
from tests.conftest import TODAY, Headers, NewUser

D = Decimal


# ---------- pure ----------


def test_work_days_put_targets_only_on_chosen_days() -> None:
    rows = breakdown("month", date(2026, 12, 1), D(40), work_days=[0, 1, 2, 3, 4])
    day_rows = [r for r in rows if r.level == "day"]
    assert all(r.date.weekday() < 5 for r in day_rows)
    assert len(day_rows) == 23  # weekdays in December 2026
    assert sum(r.value for r in day_rows) == 40
    weeks = [r for r in rows if r.level == "week"]
    assert sum(w.value for w in weeks) == 40
    # Week 4 (22-31) has 8 weekdays, the others 5: it carries the most.
    assert weeks[3].value == max(w.value for w in weeks)


def test_no_work_days_means_every_day() -> None:
    assert (
        len([r for r in breakdown("week", date(2026, 12, 14), D(7), []) if r.level == "day"]) == 7
    )


def test_day_and_week_status() -> None:
    today = TODAY
    assert day_status(date(2026, 12, 18), today, D(2), D(2)) == "hit"
    assert day_status(date(2026, 12, 18), today, D(2), D(1)) == "partly"
    assert day_status(date(2026, 12, 18), today, D(2), D(0)) == "missed"
    assert day_status(today, today, D(2), D(1)) == "today"
    assert day_status(date(2026, 12, 20), today, D(2), D(0)) == "coming"
    assert day_status(date(2026, 12, 18), today, None, D(0)) == "off"
    assert week_status(date(2026, 12, 8), date(2026, 12, 14), today, D(10), D(9)) == "missed"
    assert week_status(date(2026, 12, 15), date(2026, 12, 21), today, D(10), D(4)) == "in_progress"
    assert week_status(date(2026, 12, 15), date(2026, 12, 21), today, D(10), D(10)) == "hit"
    assert week_status(date(2026, 12, 22), date(2026, 12, 31), today, D(10), D(0)) == "coming"


# ---------- API ----------

pytestmark_api = pytest.mark.anyio


@pytest.fixture
async def me(new_user: NewUser) -> Headers:
    return await new_user()


async def goal(client: AsyncClient, headers: Headers, **body: Any) -> Any:
    response = await client.post(
        "/api/goals",
        headers=headers,
        json={
            "title": "System design hours",
            "period": "month",
            "period_start": "2026-12-01",
            "progress_mode": "target",
            "target_value": 40,
            "unit": "hours",
            **body,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


async def log(client: AsyncClient, headers: Headers, goal_id: str, value: float, day: str) -> None:
    response = await client.post(
        f"/api/goals/{goal_id}/logs", headers=headers, json={"value": value, "date": day}
    )
    assert response.status_code == 200, response.text


def day_targets(body: Any) -> dict[str, float | None]:
    return {c["date"]: c["target"] for w in body["weeks"] for c in w["days"]}


@pytestmark_api
async def test_breakdown_view(client: AsyncClient, me: Headers) -> None:
    g = await goal(client, me)
    await log(client, me, g["id"], 3, "2026-12-02")
    await log(client, me, g["id"], 1, "2026-12-03")
    body = (await client.get(f"/api/goals/{g['id']}/breakdown", headers=me)).json()

    assert body["target"] == 40 and body["done"] == 4
    assert [w["start"] for w in body["weeks"]] == [
        "2026-12-01",
        "2026-12-08",
        "2026-12-15",
        "2026-12-22",
    ]
    assert sum(w["target"] for w in body["weeks"]) == 40
    targets = day_targets(body)
    assert body["expected"] == sum(v or 0 for d, v in targets.items() if d <= str(TODAY))
    cells = {c["date"]: c for w in body["weeks"] for c in w["days"]}
    assert cells["2026-12-02"]["status"] == "hit"
    assert cells["2026-12-04"]["status"] == "missed"
    assert cells["2026-12-25"]["status"] == "coming"
    assert body["weeks"][0]["status"] == "missed"
    assert body["weeks"][2]["status"] == "in_progress"
    assert len(body["chart"]) == 31
    assert body["chart"][-1]["planned"] == 40
    assert body["chart"][18]["actual"] == 4  # 19 Dec
    assert body["chart"][19]["actual"] is None


@pytestmark_api
async def test_only_number_targets_have_a_breakdown(client: AsyncClient, me: Headers) -> None:
    g = await goal(client, me, progress_mode="manual", target_value=None)
    response = await client.get(f"/api/goals/{g['id']}/breakdown", headers=me)
    assert response.status_code == 422


@pytestmark_api
async def test_editing_a_day_updates_its_week(client: AsyncClient, me: Headers) -> None:
    g = await goal(client, me)
    url = f"/api/goals/{g['id']}/targets"
    response = await client.put(
        url, headers=me, json={"level": "day", "date": "2026-12-20", "value": 5}
    )
    assert response.status_code == 200, response.text
    body = response.json()
    week3 = body["weeks"][2]
    assert day_targets(body)["2026-12-20"] == 5
    assert week3["target"] == sum(c["target"] or 0 for c in week3["days"])

    outside = await client.put(
        url, headers=me, json={"level": "day", "date": "2027-01-02", "value": 1}
    )
    assert outside.status_code == 422


@pytestmark_api
async def test_editing_a_week_respreads_its_open_days(client: AsyncClient, me: Headers) -> None:
    g = await goal(client, me)
    url = f"/api/goals/{g['id']}/targets"
    body = (
        await client.put(url, headers=me, json={"level": "week", "date": "2026-12-22", "value": 20})
    ).json()
    week4 = body["weeks"][3]
    assert week4["target"] == 20
    assert sum(c["target"] for c in week4["days"]) == 20

    # The current week: past days keep their targets, today on shares the rest.
    before = day_targets((await client.get(f"/api/goals/{g['id']}/breakdown", headers=me)).json())
    body = (
        await client.put(url, headers=me, json={"level": "week", "date": "2026-12-15", "value": 12})
    ).json()
    after = day_targets(body)
    for d in ("2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"):
        assert after[d] == before[d]
    past = sum(before[d] or 0 for d in ("2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"))
    assert after["2026-12-19"] + after["2026-12-20"] + after["2026-12-21"] == pytest.approx(
        12 - past
    )

    bad = await client.put(
        url, headers=me, json={"level": "week", "date": "2026-12-16", "value": 3}
    )
    assert bad.status_code == 422


@pytestmark_api
async def test_replan_spreads_the_shortfall(client: AsyncClient, me: Headers) -> None:
    g = await goal(client, me)
    await log(client, me, g["id"], 10, "2026-12-05")
    body = (await client.post(f"/api/goals/{g['id']}/replan", headers=me)).json()
    targets = day_targets(body)
    future = [v for d, v in targets.items() if d >= str(TODAY)]
    assert len(future) == 13  # 19-31 Dec
    assert sum(v or 0 for v in future) == 30
    assert sum(w["target"] for w in body["weeks"] if w["end"] >= str(TODAY)) == pytest.approx(
        sum(v or 0 for d, v in targets.items() if d >= "2026-12-15")
    )


@pytestmark_api
async def test_work_days_on_update(client: AsyncClient, me: Headers) -> None:
    g = await goal(client, me)
    response = await client.patch(
        f"/api/goals/{g['id']}", headers=me, json={"work_days": [4, 0, 2, 0]}
    )
    assert response.json()["work_days"] == [0, 2, 4]
    targets = day_targets((await client.get(f"/api/goals/{g['id']}/breakdown", headers=me)).json())
    later = {d: v for d, v in targets.items() if d > str(TODAY) and v}
    assert later and all(date.fromisoformat(d).weekday() in (0, 2, 4) for d in later)
    assert targets["2026-12-02"] is not None  # past days keep their targets


@pytestmark_api
async def test_carry_unfinished_goals(client: AsyncClient, me: Headers) -> None:
    g = await goal(client, me)
    await log(client, me, g["id"], 10, "2026-12-05")
    done = await goal(client, me, title="Read 2 books", progress_mode="manual", target_value=None)
    await client.patch(f"/api/goals/{done['id']}", headers=me, json={"status": "done"})

    carry = {"period": "month", "period_start": "2026-12-19"}
    created = (await client.post("/api/goals/carry", headers=me, json=carry)).json()
    assert [(c["title"], c["period_start"], c["target_value"]) for c in created] == [
        ("System design hours", "2027-01-01", 30)
    ]
    assert (await client.post("/api/goals/carry", headers=me, json=carry)).json() == []


@pytestmark_api
async def test_trips(client: AsyncClient, me: Headers, new_user: NewUser) -> None:
    body = {
        "title": "Udaipur",
        "note": "with family",
        "start_date": "2026-12-26",
        "end_date": "2026-12-28",
        "scene": "lake",
        "budget": 12000,
        "packing": [{"text": "Charger"}, {"text": "Shawl", "done": True}],
    }
    created = await client.post("/api/trips", headers=me, json=body)
    assert created.status_code == 201, created.text
    trip = created.json()
    assert trip["packing"][1] == {"text": "Shawl", "done": True}
    idea = (await client.post("/api/trips", headers=me, json={"title": "Rishikesh"})).json()
    assert [t["title"] for t in (await client.get("/api/trips", headers=me)).json()] == [
        "Udaipur",
        "Rishikesh",
    ]

    url = f"/api/trips/{trip['id']}"
    patched = await client.patch(
        url, headers=me, json={"packing": [{"text": "Charger", "done": True}]}
    )
    assert patched.json()["packing"] == [{"text": "Charger", "done": True}]
    assert (await client.patch(url, headers=me, json={"end_date": "2026-12-01"})).status_code == 422
    assert (await client.patch(url, headers=me, json={"title": None})).status_code == 422
    bad = {"title": "x", "start_date": "2026-12-05", "end_date": "2026-12-01"}
    assert (await client.post("/api/trips", headers=me, json=bad)).status_code == 422

    other = await new_user()
    assert (await client.patch(url, headers=other, json={"title": "Mine"})).status_code == 404
    assert (await client.get("/api/trips", headers=other)).json() == []
    assert (await client.delete(f"/api/trips/{idea['id']}", headers=me)).status_code == 204


@pytestmark_api
async def test_calendar(client: AsyncClient, me: Headers) -> None:
    await client.post(
        "/api/todos", headers=me, json={"title": "Dentist", "date": "2026-12-17", "time": "17:30"}
    )
    await client.post(
        "/api/time-blocks",
        headers=me,
        json={
            "title": "Deep work",
            "date": "2026-12-17",
            "start_time": "09:00",
            "end_time": "10:00",
        },
    )
    await goal(
        client,
        me,
        title="Ship v1",
        period="week",
        period_start="2026-12-14",
        progress_mode="manual",
        target_value=None,
    )
    await client.post(
        "/api/trips",
        headers=me,
        json={"title": "Udaipur", "start_date": "2026-12-26", "end_date": "2026-12-28"},
    )
    items = (
        await client.get(
            "/api/calendar", headers=me, params={"start": "2026-11-30", "end": "2027-01-03"}
        )
    ).json()
    seen = [(i["date"], i["kind"], i["title"]) for i in items]
    assert ("2026-12-14", "goal", "Week 51 goals") in seen
    assert ("2026-12-26", "trip", "Trip: Udaipur") in seen
    assert ("2026-12-28", "trip", "Trip: back home") in seen
    day17 = [(k, t) for d, k, t in seen if d == "2026-12-17"]
    assert day17 == [("block", "Deep work"), ("todo", "Dentist")]  # by time
    todo = next(i for i in items if i["kind"] == "todo")
    assert todo["movable"] is True and todo["time"] == "17:30:00"

    too_long = await client.get(
        "/api/calendar", headers=me, params={"start": "2026-01-01", "end": "2026-12-31"}
    )
    assert too_long.status_code == 422
