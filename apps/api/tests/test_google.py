"""Two-way Google Calendar sync, against a small stand-in for Google's own API."""

import datetime as dt
import json
import re
from collections.abc import Iterator
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
import jwt
import pytest
from httpx import AsyncClient
from sqlalchemy import select, update

from app.core import db
from app.core.config import get_settings
from app.events.models import EventRow
from app.google import client as google_client
from app.google import mapping, oauth
from app.google.client import GoogleApi, get_google
from app.google.models import GoogleEventRow, GoogleLinkRow
from app.main import app
from app.profiles.models import ProfileRow
from tests.conftest import Headers, NewUser

pytestmark = pytest.mark.anyio
RETURN = "https://dina.example/settings/google"
IST = ZoneInfo("Asia/Kolkata")
Json = dict[str, Any]


def soon(days: int) -> dt.date:
    return dt.datetime.now(IST).date() + dt.timedelta(days=days)


class FakeCalendar:
    """Google's side: events by id, a change counter as the sync token, and switches to fail."""

    def __init__(self) -> None:
        self.events: dict[str, Json] = {}
        self.version: dict[str, int] = {}
        self.clock = 0
        self.account = "me@gmail.com"
        self.scope = google_client.SCOPE
        self.signed_out = False
        self.down = False
        self.stale_tokens = False
        self.refuse: str | None = None  # a reason to refuse writes with
        self.writes: list[tuple[str, str, Json]] = []
        self.sent: list[httpx.Request] = []

    def put(self, item: Json, *, age: int = 0) -> None:
        """Someone changes an event in Google Calendar."""
        self.clock += 1
        when = dt.datetime.now(dt.UTC) + dt.timedelta(seconds=1 - age)
        old = self.events.get(item["id"], {})
        self.events[item["id"]] = {
            "status": "confirmed",
            "iCalUID": f"{item.get('recurringEventId', item['id'])}@google.com",
            **old,
            **item,
            "updated": when.isoformat().replace("+00:00", "Z"),
        }
        self.version[item["id"]] = self.clock

    def timed(self, id_: str, title: str, day: dt.date, at: str, end: str, **more: Any) -> None:
        self.put(
            {
                "id": id_,
                "summary": title,
                "start": {"dateTime": f"{day}T{at}:00+05:30", "timeZone": "Asia/Kolkata"},
                "end": {"dateTime": f"{day}T{end}:00+05:30", "timeZone": "Asia/Kolkata"},
                **more,
            }
        )

    def cancel(self, id_: str) -> None:
        self.put({"id": id_, "status": "cancelled"})

    def live(self) -> dict[str, Json]:
        return {k: v for k, v in self.events.items() if v["status"] != "cancelled"}

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.sent.append(request)
        path = urlsplit(str(request.url)).path
        q = dict(request.url.params)
        if self.down:
            return httpx.Response(503)
        if path.endswith("/token"):
            form = {k: v[0] for k, v in parse_qs(request.content.decode()).items()}
            if self.signed_out:
                return httpx.Response(400, json={"error": "invalid_grant"})
            if form["grant_type"] == "authorization_code":
                assert form["code"] == "good" and form["redirect_uri"] == RETURN
                return httpx.Response(
                    200,
                    json={"access_token": "at", "refresh_token": "rt-1", "scope": self.scope},
                )
            assert form["refresh_token"] == "rt-1"
            return httpx.Response(200, json={"access_token": "at"})
        if path.endswith("/revoke"):
            return httpx.Response(200)
        assert request.headers["Authorization"] == "Bearer at"
        if path.endswith("/events") and request.method == "GET":
            return self._list(q)
        id_ = unquote(path.rpartition("/")[2])
        if request.method == "GET":
            return httpx.Response(200, json=self.events[id_])
        assert q["sendUpdates"] == "none", "guests must never be emailed"
        if self.refuse:
            error = {"error": {"errors": [{"reason": self.refuse}]}}
            return httpx.Response(403, json=error)
        body = json.loads(request.content) if request.content else {}
        if request.method == "POST":
            id_ = body["id"]
            assert re.fullmatch(r"[a-v0-9]{5,1024}", id_)
            if id_ in self.events:
                return httpx.Response(409, json={"error": {"errors": [{"reason": "duplicate"}]}})
        elif id_ not in self.events:
            return httpx.Response(404)
        elif self.events[id_]["status"] == "cancelled" and "status" not in body:
            return httpx.Response(410, json={"error": {"errors": [{"reason": "deleted"}]}})
        self.writes.append((request.method, id_, body))
        if request.method == "DELETE":
            self.cancel(id_)
            return httpx.Response(204)
        for side in ("start", "end"):  # nulls clear a field
            if side in body:
                body[side] = {k: v for k, v in body[side].items() if v is not None}
        self.put({**body, "id": id_})
        return httpx.Response(200, json=self.events[id_])

    def _list(self, q: dict[str, str]) -> httpx.Response:
        if "syncToken" in q:
            assert not {"timeMin", "iCalUID", "timeMax", "q", "orderBy"} & q.keys()
            if self.stale_tokens:
                self.stale_tokens = False
                return httpx.Response(410, json={"error": {"errors": [{"reason": "x"}]}})
        since = int(q.get("syncToken", 0))
        found = [e for k, e in self.events.items() if self.version[k] > since]
        if "iCalUID" in q:
            found = [e for e in found if e["iCalUID"] == q["iCalUID"]]
        size = int(q["maxResults"]) if q["maxResults"] == "1" else 2  # always make it page
        at = int(q.get("pageToken", 0))
        page: Json = {"summary": self.account, "items": found[at : at + size]}
        if at + size < len(found):
            page["nextPageToken"] = str(at + size)
        else:
            page["nextSyncToken"] = str(self.clock)
        return httpx.Response(200, json=page)


@pytest.fixture
def google(client: AsyncClient) -> Iterator[FakeCalendar]:
    fake = FakeCalendar()
    api = GoogleApi("client-id", "client-secret", httpx.MockTransport(fake))
    app.dependency_overrides[get_google] = lambda: api
    yield fake


async def connect(client: AsyncClient, me: Headers) -> Json:
    r = await client.post("/api/google/connect", json={"redirect_uri": RETURN}, headers=me)
    url = urlsplit(r.json()["url"])
    query = {k: v[0] for k, v in parse_qs(url.query).items()}
    assert url.netloc == "accounts.google.com"
    assert query["access_type"] == "offline" and query["prompt"] == "consent"
    assert query["redirect_uri"] == RETURN and query["scope"] == google_client.SCOPE
    body = {"code": "good", "state": query["state"]}
    r = await client.post("/api/google/callback", json=body, headers=me)
    assert r.status_code == 200, r.text
    return dict((await client.post("/api/google/sync", headers=me)).json())


async def add(client: AsyncClient, me: Headers, title: str, day: dt.date, **more: Any) -> Json:
    body = {"title": title, "start_date": str(day), **more}
    r = await client.post("/api/events", json=body, headers=me)
    assert r.status_code == 201, r.text
    return dict(r.json())


async def everything(client: AsyncClient, me: Headers) -> dict[str, Json]:
    return {e["title"]: e for e in (await client.get("/api/events/all", headers=me)).json()}


async def shown(client: AsyncClient, me: Headers, start: dt.date, end: dt.date) -> list[Any]:
    q = {"start": str(start), "end": str(end)}
    items = (await client.get("/api/calendar", params=q, headers=me)).json()
    return [(i["title"], i["date"], i["time"]) for i in items if i["kind"] == "event"]


async def resync(client: AsyncClient, me: Headers) -> Json:
    r = await client.post("/api/google/sync", headers=me)
    assert r.status_code == 200, r.text
    return dict(r.json())


def uid(headers: Headers) -> UUID:
    token = headers["Authorization"].removeprefix("Bearer ")
    return UUID(jwt.decode(token, options={"verify_signature": False})["sub"])


# ---------- signing in ----------


async def test_off_until_configured(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    status = (await client.get("/api/google", headers=me)).json()
    assert not status["configured"] and not status["connected"]
    r = await client.post("/api/google/connect", json={"redirect_uri": RETURN}, headers=me)
    assert r.status_code == 422


async def test_sign_in_is_bound_to_the_person_and_the_token_is_encrypted(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me, other = await new_user(), await new_user()
    for bad in ("https://evil.example/x", "http://dina.example/settings/google", RETURN + "?a=1"):
        r = await client.post("/api/google/connect", json={"redirect_uri": bad}, headers=me)
        assert r.status_code == 422

    r = await client.post("/api/google/connect", json={"redirect_uri": RETURN}, headers=other)
    state = parse_qs(urlsplit(r.json()["url"]).query)["state"][0]
    body = {"code": "good", "state": state}
    assert (await client.post("/api/google/callback", json=body, headers=me)).status_code == 422

    google.scope = "openid"  # the calendar box left unticked
    r = await client.post("/api/google/callback", json=body, headers=other)
    assert r.status_code == 422 and "Allow access" in r.json()["detail"]
    google.scope = google_client.SCOPE

    status = await connect(client, me)
    assert status["connected"] and status["account"] == "me@gmail.com" and status["synced_at"]
    async with db.get_sessionmaker()() as s:
        link = await s.scalar(select(GoogleLinkRow).where(GoogleLinkRow.user_id == uid(me)))
    assert link is not None and "rt-1" not in link.refresh_token
    assert not (await client.get("/api/google", headers=other)).json()["connected"]
    exported = (await client.get("/api/backup/export", headers=me)).json()["tables"]
    assert "google_links" not in exported and "google_events" not in exported


# ---------- here → Google ----------


async def test_changes_here_reach_google_at_once(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    await client.get("/api/me", headers=me)
    before = await add(client, me, "Asha", dt.date(1996, 3, 4), kind="birthday")
    await add(client, me, "Long ago", soon(-200))
    await connect(client, me)
    assert set(google.events) == {UUID(before["id"]).hex}, "old one-off events aren't sent"
    asha = google.events[UUID(before["id"]).hex]
    assert asha["start"] == {"date": "1996-03-04"} and asha["end"] == {"date": "1996-03-05"}
    assert asha["recurrence"] == ["RRULE:FREQ=YEARLY"]
    assert asha["reminders"] == {"useDefault": False}

    day = soon(3)
    event = await add(client, me, "Dentist", day, time="17:00", end_time="17:45")
    id_ = UUID(event["id"]).hex
    sent = google.events[id_]
    assert sent["start"] == {"dateTime": f"{day}T17:00:00", "timeZone": "Asia/Kolkata"}
    assert sent["end"]["dateTime"] == f"{day}T17:45:00"

    google.writes.clear()
    url = f"/api/events/{event['id']}"
    await client.patch(url, json={"title": "Dentist, Dr Rao"}, headers=me)
    assert google.writes == [("PATCH", id_, {"summary": "Dentist, Dr Rao"})], "only what changed"

    await client.patch(url, json={"time": None}, headers=me)  # now all day
    assert google.events[id_]["start"] == {"date": str(day)}

    google.writes.clear()
    await resync(client, me)
    await resync(client, me)
    assert google.writes == [], "its own changes don't come back round"

    await client.delete(url, headers=me)
    assert google.events[id_]["status"] == "cancelled"
    assert "Dentist, Dr Rao" not in await everything(client, me)


async def test_no_end_stays_no_end_and_overnight_works(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    await connect(client, me)
    call = await add(client, me, "Call", soon(2), time="23:45")
    bus = await add(client, me, "Bus", soon(2), time="22:00", end_time="06:00")
    assert bus["end_date"] == str(soon(3))
    assert google.events[UUID(call["id"]).hex]["end"]["dateTime"] == f"{soon(3)}T00:15:00"
    await resync(client, me)
    mine = await everything(client, me)
    assert mine["Call"]["end_time"] is None and mine["Call"]["end_date"] is None
    assert mine["Bus"]["end_time"] == "06:00:00"
    assert await shown(client, me, soon(2), soon(4)) == [
        ("Bus", str(soon(2)), "22:00:00"),
        ("Call", str(soon(2)), "23:45:00"),
    ]


async def test_google_being_down_delays_but_loses_nothing(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    await connect(client, me)
    google.down = True
    event = await add(client, me, "Offline", soon(1))
    gone = await add(client, me, "Made and dropped", soon(1))
    await client.delete(f"/api/events/{gone['id']}", headers=me)
    status = await resync(client, me)
    assert status["problem"] and not status["signed_out"] and google.events == {}
    google.down = False
    status = await resync(client, me)
    assert status["problem"] is None
    assert set(google.events) == {UUID(event["id"]).hex}


async def test_a_lost_answer_never_adds_twice(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    """Google took it, but the link was never saved (a crash in between)."""
    me = await new_user()
    await connect(client, me)
    event = await add(client, me, "Once", soon(1))
    async with db.get_sessionmaker()() as s, s.begin():
        row = await s.scalar(select(GoogleEventRow).where(GoogleEventRow.user_id == uid(me)))
        await s.delete(row)
    await resync(client, me)
    assert set(google.live()) == {UUID(event["id"]).hex}
    assert len(await everything(client, me)) == 1


async def test_a_refused_change_goes_back_to_googles_version(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    google.timed("boss1", "Review", soon(1), "10:00", "11:00")
    await connect(client, me)
    event = (await everything(client, me))["Review"]
    google.refuse = "forbiddenForNonOrganizer"
    await client.patch(f"/api/events/{event['id']}", json={"time": "15:00"}, headers=me)
    assert (await everything(client, me))["Review"]["time"] == "10:00:00"
    status = (await client.get("/api/google", headers=me)).json()
    assert "Review" in status["notice"] and status["problem"] is None

    google.refuse = "rateLimitExceeded"  # busy isn't a refusal: try again later
    await client.patch(f"/api/events/{event['id']}", json={"title": "Review 2"}, headers=me)
    assert "Review 2" in await everything(client, me)
    google.refuse = None
    await resync(client, me)
    assert google.events["boss1"]["summary"] == "Review 2"


# ---------- Google → here ----------


async def test_changes_in_google_arrive(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    google.timed("g1", "Stand-up", soon(1), "09:30", "09:45", description="<b>Bring</b> notes")
    google.put(
        {
            "id": "g2",
            "summary": "Goa",
            "start": {"date": str(soon(5))},
            "end": {"date": str(soon(8))},
        }
    )
    google.put(
        {
            "id": "place",
            "eventType": "workingLocation",
            "start": {"date": str(soon(1))},
            "end": {"date": str(soon(2))},
        }
    )
    mine = [{"self": True, "responseStatus": "declined"}]
    google.timed("no", "Declined", soon(1), "12:00", "13:00", attendees=mine)
    await connect(client, me)
    got = await everything(client, me)
    assert set(got) == {"Stand-up", "Goa"}
    assert got["Stand-up"]["note"] == "Bring notes" and got["Stand-up"]["end_time"] == "09:45:00"
    assert got["Stand-up"]["remind_offsets"] == [30], "timed events ring here too"
    assert got["Goa"]["remind_offsets"] == []
    assert got["Goa"]["end_date"] == str(soon(7))
    assert await shown(client, me, soon(6), soon(9)) == [
        ("Goa", str(soon(6)), None),
        ("Goa", str(soon(7)), None),
    ]
    assert google.writes == []

    # The same clock in another zone's words, then a rename and a deletion.
    start = {"dateTime": f"{soon(2)}T04:00:00Z", "timeZone": "UTC"}
    end = {"dateTime": f"{soon(2)}T05:00:00Z", "timeZone": "UTC"}
    google.put({"id": "g1", "summary": "Daily", "start": start, "end": end})
    google.cancel("g2")
    await resync(client, me)
    got = await everything(client, me)
    assert set(got) == {"Daily"}
    assert (got["Daily"]["start_date"], got["Daily"]["time"]) == (str(soon(2)), "09:30:00")
    assert google.writes == []


async def test_a_long_description_and_guests_survive_an_edit_here(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    long = "x" * 5000
    google.timed("g1", "Plan", soon(1), "10:00", "11:00", description=long, location="Room 4")
    await connect(client, me)
    event = (await everything(client, me))["Plan"]
    assert len(event["note"]) == 1000
    # The dialog sends every field, changed or not.
    body = {k: event[k] for k in ("title", "note", "start_date", "time", "end_time", "rrule")}
    await client.patch(f"/api/events/{event['id']}", json={**body, "title": "Plan B"}, headers=me)
    there = google.events["g1"]
    assert there["summary"] == "Plan B"
    assert there["description"] == long and there["location"] == "Room 4"


async def test_the_latest_change_wins(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    google.timed("g1", "One", soon(1), "10:00", "11:00")
    google.timed("g2", "Two", soon(1), "12:00", "13:00")
    await connect(client, me)
    ids = {t: e["id"] for t, e in (await everything(client, me)).items()}
    google.down = True  # so both sides change before they next meet
    await client.patch(f"/api/events/{ids['One']}", json={"title": "One, here"}, headers=me)
    await client.patch(f"/api/events/{ids['Two']}", json={"title": "Two, here"}, headers=me)
    google.down = False
    google.put({"id": "g1", "summary": "One, there"})  # after
    google.put({"id": "g2", "summary": "Two, there"}, age=600)  # before
    await resync(client, me)
    assert set(await everything(client, me)) == {"One, there", "Two, here"}
    assert {e["summary"] for e in google.events.values()} == {"One, there", "Two, here"}


async def test_events_typed_into_both_are_joined_not_doubled(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    await add(client, me, "dentist", soon(4), time="17:00")
    google.timed("g1", "Dentist", soon(4), "17:00", "18:00")
    await connect(client, me)
    assert set(google.live()) == {"g1"}
    got = await everything(client, me)
    assert len(got) == 1 and next(iter(got.values()))["end_time"] == "18:00:00"


# ---------- repeats ----------


async def test_a_series_with_moved_and_cancelled_days(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    first = soon(1)

    def at(n: int) -> dt.date:
        return first + dt.timedelta(days=n)

    def original(n: int) -> Json:
        stamp = dt.datetime.combine(at(n), dt.time(4, 30)).strftime("%Y%m%dT%H%M%SZ")
        return {
            "id": f"s1_{stamp}",
            "recurringEventId": "s1",
            "originalStartTime": {"dateTime": f"{at(n)}T10:00:00+05:30"},
        }

    until = dt.datetime.combine(at(5), dt.time(18, 29, 59)).strftime("%Y%m%dT%H%M%SZ")
    google.timed(
        "s1", "Gym", first, "10:00", "11:00", recurrence=[f"RRULE:FREQ=DAILY;UNTIL={until}"]
    )
    moved = original(1)
    google.timed(
        moved["id"],
        "Gym, late",
        at(1),
        "19:00",
        "20:00",
        **{k: moved[k] for k in ("recurringEventId", "originalStartTime")},
    )
    google.put({**original(2), "status": "cancelled"})
    await connect(client, me)
    expected = [
        ("Gym", str(at(0)), "10:00:00"),
        ("Gym, late", str(at(1)), "19:00:00"),
        ("Gym", str(at(3)), "10:00:00"),
        ("Gym", str(at(4)), "10:00:00"),
        ("Gym", str(at(5)), "10:00:00"),
    ]
    assert await shown(client, me, first, at(10)) == expected
    assert google.writes == []

    # The moved day is changed here: only that day changes there.
    late = (await everything(client, me))["Gym, late"]
    await client.patch(f"/api/events/{late['id']}", json={"title": "Swim"}, headers=me)
    assert google.writes == [("PATCH", moved["id"], {"summary": "Swim"})]

    # Another day is cancelled later, then the whole series is deleted here.
    google.put({**original(4), "status": "cancelled"})
    await resync(client, me)
    assert ("Gym", str(at(4)), "10:00:00") not in await shown(client, me, first, at(10))
    gym = (await everything(client, me))["Gym"]
    assert gym["rrule"] == f"FREQ=DAILY;UNTIL={at(5):%Y%m%d}"
    await client.delete(f"/api/events/{gym['id']}", headers=me)
    assert google.events["s1"]["status"] == "cancelled"
    assert await shown(client, me, first, at(10)) == []


async def test_a_new_schedule_forgets_old_exceptions(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    first = soon(1)
    google.timed("s1", "Yoga", first, "07:00", "08:00", recurrence=["RRULE:FREQ=DAILY;COUNT=3"])
    day = first + dt.timedelta(days=1)
    google.put(
        {
            "id": "s1_x",
            "recurringEventId": "s1",
            "originalStartTime": {"dateTime": f"{day}T07:00:00+05:30"},
            "status": "cancelled",
        }
    )
    await connect(client, me)
    assert len(await shown(client, me, first, soon(9))) == 2
    del google.events["s1_x"]  # Google drops exceptions when the whole series moves
    google.timed("s1", "Yoga", first, "08:00", "09:00")
    await resync(client, me)
    assert len(await shown(client, me, first, soon(9))) == 3


async def test_a_foreign_series_follows_its_own_clock(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    """Mondays at 10 pm in New York are Tuesday mornings in India, an hour later in winter."""
    me = await new_user()
    google.put(
        {
            "id": "ny",
            "summary": "NY call",
            "start": {"dateTime": "2027-03-08T22:00:00-05:00", "timeZone": "America/New_York"},
            "end": {"dateTime": "2027-03-08T23:00:00-05:00", "timeZone": "America/New_York"},
            "recurrence": ["RRULE:FREQ=WEEKLY;BYDAY=MO"],
        }
    )
    await connect(client, me)
    assert await shown(client, me, dt.date(2027, 3, 9), dt.date(2027, 3, 17)) == [
        ("NY call", "2027-03-09", "08:30:00"),
        ("NY call", "2027-03-16", "07:30:00"),  # daylight saving began on the 14th
    ]
    event = (await everything(client, me))["NY call"]
    assert event["tz"] == "America/New_York" and event["time"] == "22:00:00"


async def test_moving_to_another_time_zone_keeps_the_moment(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    await connect(client, me)
    await add(client, me, "Flight", soon(3), time="01:00", end_time="02:00")
    google.writes.clear()
    async with db.get_sessionmaker()() as s, s.begin():
        await s.execute(
            update(ProfileRow).where(ProfileRow.user_id == uid(me)).values(timezone="Europe/London")
        )
    await resync(client, me)
    event = (await everything(client, me))["Flight"]
    assert event["start_date"] == str(soon(2)) and event["tz"] == "Europe/London"
    assert google.writes == []


# ---------- staying connected ----------


async def test_an_expired_sync_token_starts_over_without_doubles(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    google.timed("g1", "Keep", soon(1), "10:00", "11:00")
    google.timed("g2", "Drop", soon(1), "12:00", "13:00")
    await connect(client, me)
    google.cancel("g2")
    google.stale_tokens = True
    status = await resync(client, me)
    assert status["problem"] is None
    assert set(await everything(client, me)) == {"Keep"}


async def test_signed_out_stops_and_says_so_until_connected_again(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    google.timed("g1", "Mine", soon(1), "10:00", "11:00")
    await connect(client, me)
    google.signed_out = True
    status = await resync(client, me)
    assert status["signed_out"] and "Connect again" in status["problem"]
    today = (await client.get("/api/today", headers=me)).json()
    assert "Google Calendar isn't syncing" in json.dumps(today)
    sent = len(google.sent)
    await add(client, me, "Meanwhile", soon(2))
    assert len(google.sent) == sent, "no pointless calls while signed out"

    google.signed_out = False
    status = await connect(client, me)
    assert not status["signed_out"] and status["problem"] is None
    assert {e["summary"] for e in google.live().values()} == {"Mine", "Meanwhile"}
    assert len(await everything(client, me)) == 2


async def test_disconnecting_keeps_both_sides_and_reconnecting_joins_them(
    client: AsyncClient, new_user: NewUser, google: FakeCalendar
) -> None:
    me = await new_user()
    google.timed("g1", "There", soon(1), "10:00", "11:00")
    await add(client, me, "Here", soon(1))
    await connect(client, me)
    assert (await client.delete("/api/google", headers=me)).status_code == 204
    assert google.sent[-1].url.path == "/revoke"
    assert not (await client.get("/api/google", headers=me)).json()["connected"]
    assert set(await everything(client, me)) == {"There", "Here"}
    await connect(client, me)
    assert set(await everything(client, me)) == {"There", "Here"}
    assert len(google.live()) == 2


async def test_the_reminder_job_syncs_too(
    client: AsyncClient,
    new_user: NewUser,
    google: FakeCalendar,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(get_settings(), "cron_secret", "cron-test")
    me = await new_user()
    await connect(client, me)
    google.timed("g1", "From my phone", soon(1), "10:00", "11:00")
    r = await client.post("/api/cron/reminders", headers={"Authorization": "Bearer cron-test"})
    assert r.status_code == 200
    assert "From my phone" in await everything(client, me)


# ---------- the mapping on its own ----------


def _row(**values: Any) -> EventRow:
    base = {"title": "T", "note": "", "kind": "event", "remind_offsets": [], "skip_dates": []}
    return EventRow(**{**base, **values})


async def test_timed_repeats_end_at_the_end_of_their_last_day() -> None:
    row = _row(start_date=dt.date(2027, 1, 1), time=dt.time(9), rrule="FREQ=DAILY;UNTIL=20270131")
    fields = mapping.fields_of(row, "Asia/Kolkata")
    body = mapping.to_google(fields, None, [dt.date(2027, 1, 5)])
    assert body["recurrence"] == [
        "RRULE:FREQ=DAILY;UNTIL=20270131T182959Z",
        "EXDATE;TZID=Asia/Kolkata:20270105T090000",
    ]
    back = mapping.from_google({"id": "x", **body}, "Asia/Kolkata")
    assert back.fields == fields and back.skips == [dt.date(2027, 1, 5)]


async def test_an_until_before_the_days_turn_leaves_that_day_out() -> None:
    item = {
        "summary": "T",
        "start": {"dateTime": "2027-01-01T09:00:00+05:30", "timeZone": "Asia/Calcutta"},
        "end": {"dateTime": "2027-01-01T10:00:00+05:30", "timeZone": "Asia/Calcutta"},
        "recurrence": ["RRULE:FREQ=DAILY;UNTIL=20270110T000000Z"],
    }
    fields = mapping.from_google(item, "Asia/Kolkata").fields
    assert fields["rrule"] == "FREQ=DAILY;UNTIL=20270109"
    assert fields["tz"] == "Asia/Kolkata", "the same clock under its old name"


async def test_what_cant_be_shown_is_left_alone() -> None:
    times = {"start": {"date": "2027-01-01"}, "end": {"date": "2027-01-02"}}
    for lines in (["RRULE:FREQ=HOURLY"], ["RRULE:FREQ=DAILY", "RDATE;VALUE=DATE:20270303"]):
        with pytest.raises(ValueError):
            mapping.from_google({**times, "recurrence": lines}, "UTC")
    contact = {"eventType": "birthday", "birthdayProperties": {"contact": "people/c1"}}
    assert not mapping.wanted(contact)


async def test_state_is_refused_after_a_change_of_secret() -> None:
    one, two = GoogleApi("id", "one"), GoogleApi("id", "two")
    user = UUID(int=7)
    state = oauth.make_state(one, user, RETURN)
    assert oauth.read_state(one, user, state) == RETURN
    assert oauth.read_state(two, user, state) is None
    assert oauth.unseal(one, oauth.seal(one, "rt")) == "rt"
    with pytest.raises(google_client.SignedOutError):
        oauth.unseal(two, oauth.seal(one, "rt"))
