"""Phase 6: events, push, cron reminders and the Telegram bot."""

import datetime as dt
from collections.abc import Iterator, Sequence
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

import jwt
import pytest
from httpx import AsyncClient
from sqlalchemy import select, update

from app.core import db
from app.core.config import get_settings
from app.habits.models import HabitLogRow, HabitRow, HabitSkipRow
from app.journal.models import JournalEntryRow
from app.main import app
from app.pomodoro.models import FocusAlarmRow
from app.push.sender import get_push_sender
from app.reminders.models import ReminderSnoozeRow
from app.telegram.client import get_telegram_client
from app.today.weather import get_weather_source
from app.todos.models import TodoRow
from tests.conftest import TODAY, Headers, NewUser

pytestmark = pytest.mark.anyio
SECRETS = {
    "CRON_SECRET": "cron-test",
    "TELEGRAM_WEBHOOK_SECRET": "tg-test",
    "TELEGRAM_BOT_TOKEN": "x",
}


class FakePush:
    def __init__(self, alive: bool = True) -> None:
        self.alive = alive
        self.sent: list[Any] = []

    async def __call__(self, sub: Any, message: Any) -> bool:
        self.sent.append(message)
        return self.alive


class FakeBot:
    def __init__(self) -> None:
        self.sent: list[tuple[int, str]] = []
        self.buttons: list[list[tuple[str, str]]] = []
        self.answers: list[str] = []
        self.cleared: list[int] = []
        self.files: list[tuple[int, str, bytes]] = []

    async def send(self, chat_id: int, text: str, buttons: Sequence[tuple[str, str]] = ()) -> bool:
        self.sent.append((chat_id, text))
        self.buttons.append(list(buttons))
        return True

    async def answer(self, callback_id: str, text: str) -> None:
        self.answers.append(text)

    async def clear_buttons(self, chat_id: int, message_id: int) -> None:
        self.cleared.append(message_id)

    async def send_document(
        self, chat_id: int, filename: str, content: bytes, caption: str
    ) -> bool:
        self.files.append((chat_id, filename, content))
        return True


@pytest.fixture
def secrets(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for key, value in SECRETS.items():
        monkeypatch.setenv(key, value)
    get_settings.cache_clear()
    yield
    monkeypatch.undo()
    get_settings.cache_clear()


@pytest.fixture
def push() -> FakePush:
    fake = FakePush()
    app.dependency_overrides[get_push_sender] = lambda: fake
    return fake


@pytest.fixture
def bot() -> FakeBot:
    fake = FakeBot()
    app.dependency_overrides[get_telegram_client] = lambda: fake
    return fake


def user_id(headers: Headers) -> UUID:
    token = headers["Authorization"].split()[1]
    return UUID(jwt.decode(token, options={"verify_signature": False})["sub"])


async def subscribe(client: AsyncClient, me: Headers, endpoint: str) -> None:
    body = {"endpoint": endpoint, "keys": {"p256dh": "k", "auth": "a"}}
    assert (await client.post("/api/push/subscriptions", json=body, headers=me)).status_code == 204


# ---------- events ----------


async def test_birthday_repeats_yearly_and_shows_up_everywhere(
    client: AsyncClient, new_user: NewUser
) -> None:
    me = await new_user()
    birthday = {"title": "Asha", "kind": "birthday", "start_date": "1990-12-23"}
    created = (await client.post("/api/events", json=birthday, headers=me)).json()
    assert created["rrule"] == "FREQ=YEARLY"
    assert created["remind_offsets"] == [0]

    found = (
        await client.get(
            "/api/events", params={"start": "2026-12-01", "end": "2026-12-31"}, headers=me
        )
    ).json()
    assert [(o["date"], o["years"]) for o in found] == [("2026-12-23", 36)]

    cal = (
        await client.get(
            "/api/calendar", params={"start": "2026-12-21", "end": "2026-12-27"}, headers=me
        )
    ).json()
    assert any(i["kind"] == "birthday" and i["title"] == "Asha" for i in cal)

    summary = (await client.get("/api/today", headers=me)).json()
    assert any(c["title"] == "Asha" for c in summary["coming"])
    assert any("Asha" in a["title"] for a in summary["attention"])  # no gift yet

    gift = {"year": 2026, "sorted": True}
    assert (
        await client.put(f"/api/events/{created['id']}/gift", json=gift, headers=me)
    ).status_code == 200
    summary = (await client.get("/api/today", headers=me)).json()
    assert not any("Asha" in a["title"] for a in summary["attention"])


async def test_bad_rrule_is_rejected_and_events_are_private(
    client: AsyncClient, new_user: NewUser
) -> None:
    me, other = await new_user(), await new_user()
    bad = {"title": "Gym", "start_date": str(TODAY), "rrule": "FREQ=SOMETIMES"}
    assert (await client.post("/api/events", json=bad, headers=me)).status_code == 422
    good = {
        "title": "Gym",
        "start_date": str(TODAY),
        "rrule": "FREQ=WEEKLY;COUNT=3",
        "time": "07:00",
    }
    event = (await client.post("/api/events", json=good, headers=me)).json()
    assert event["remind_offsets"] == [30]
    assert (await client.delete(f"/api/events/{event['id']}", headers=other)).status_code == 404
    found = (
        await client.get(
            "/api/events", params={"start": str(TODAY), "end": "2027-01-31"}, headers=me
        )
    ).json()
    assert len(found) == 3


# ---------- push ----------


async def test_push_subscribe_and_dead_devices_are_dropped(
    client: AsyncClient, new_user: NewUser
) -> None:
    me = await new_user()
    await subscribe(client, me, "https://push.example/a")
    await subscribe(client, me, "https://push.example/a")  # same device again: still one
    assert (await client.get("/api/push", headers=me)).json()["devices"] == 1
    app.dependency_overrides[get_push_sender] = lambda: FakePush(alive=False)
    assert (await client.post("/api/push/test", headers=me)).json()["devices"] == 0
    assert (await client.get("/api/push", headers=me)).json()["devices"] == 0


# ---------- cron ----------


async def test_cron_needs_the_secret(client: AsyncClient, secrets: None) -> None:
    assert (await client.post("/api/cron/reminders")).status_code == 401
    bad = {"Authorization": "Bearer nope"}
    assert (await client.post("/api/cron/reminders", headers=bad)).status_code == 401


async def test_cron_is_off_without_a_secret(client: AsyncClient) -> None:
    assert (await client.post("/api/cron/reminders")).status_code == 503


async def test_cron_sends_a_timed_todo_once(
    client: AsyncClient, new_user: NewUser, secrets: None, push: FakePush, bot: FakeBot
) -> None:
    me = await new_user()
    profile = (await client.get("/api/me", headers=me)).json()
    await subscribe(client, me, "https://push.example/cron")
    local = dt.datetime.now(ZoneInfo(profile["timezone"])) + dt.timedelta(minutes=5)
    async with db.get_sessionmaker()() as session, session.begin():
        session.add(
            TodoRow(
                user_id=user_id(me),
                title="Call Rahul",
                date=local.date(),
                time=local.time().replace(second=0, microsecond=0),
                source="own",
            )
        )
    cron = {"Authorization": "Bearer cron-test"}
    first = (await client.post("/api/cron/reminders", headers=cron)).json()
    assert first["sent"] >= 1
    assert any(m.title == "Call Rahul" for m in push.sent)
    push.sent.clear()
    await client.post("/api/cron/reminders", headers=cron)
    assert not any(m.title == "Call Rahul" for m in push.sent)


async def test_habit_pings_ten_minutes_before_and_not_once_done(
    client: AsyncClient, new_user: NewUser, secrets: None, push: FakePush, bot: FakeBot
) -> None:
    me = await new_user()
    profile = (await client.get("/api/me", headers=me)).json()
    await subscribe(client, me, "https://push.example/habit")
    now = dt.datetime.now(ZoneInfo(profile["timezone"])).replace(second=0, microsecond=0)
    soon, later = now + dt.timedelta(minutes=5), now + dt.timedelta(minutes=30)
    done = now + dt.timedelta(minutes=3)
    async with db.get_sessionmaker()() as session, session.begin():
        uid = user_id(me)
        rows = {
            name: HabitRow(user_id=uid, name=name, remind_at=at.time(), start_date=at.date())
            for name, at in (("Stretch", soon), ("Read", later), ("Walk", done), ("Swim", soon))
        }
        session.add_all(rows.values())
        await session.flush()
        session.add(HabitLogRow(user_id=uid, habit_id=rows["Walk"].id, log_date=done.date()))
        session.add(HabitSkipRow(user_id=uid, habit_id=rows["Swim"].id, day=soon.date()))
    cron = {"Authorization": "Bearer cron-test"}
    await client.post("/api/cron/reminders", headers=cron)
    titles = [m.title for m in push.sent]
    assert "Stretch" in titles  # 5 minutes away: inside the 10-minute lead
    assert "Read" not in titles  # 30 minutes away: not yet
    assert "Walk" not in titles  # already checked in
    assert "Swim" not in titles  # a planned day off
    stretch = next(m for m in push.sent if m.title == "Stretch")
    assert f"at {soon:%H:%M}" in stretch.body


async def test_snooze_sends_it_again_in_ten_minutes(
    client: AsyncClient, new_user: NewUser, secrets: None, push: FakePush, bot: FakeBot
) -> None:
    me = await new_user()
    profile = (await client.get("/api/me", headers=me)).json()
    await subscribe(client, me, "https://push.example/snooze")
    local = dt.datetime.now(ZoneInfo(profile["timezone"])) + dt.timedelta(minutes=5)
    async with db.get_sessionmaker()() as session, session.begin():
        session.add(
            TodoRow(
                user_id=user_id(me),
                title="Stand-up",
                date=local.date(),
                time=local.time().replace(second=0, microsecond=0),
                source="own",
            )
        )
    cron = {"Authorization": "Bearer cron-test"}
    await client.post("/api/cron/reminders", headers=cron)
    [first] = [m for m in push.sent if m.title == "Stand-up"]
    assert first.snooze

    for _ in range(2):  # the same notification snoozes once
        res = await client.post("/api/reminders/snooze", json={"token": first.snooze})
        assert res.status_code == 204
    forged = first.snooze[:-2] + ("AA" if not first.snooze.endswith("AA") else "BB")
    assert (await client.post("/api/reminders/snooze", json={"token": forged})).status_code == 403

    async with db.get_sessionmaker()() as session, session.begin():
        rows = (
            await session.scalars(
                select(ReminderSnoozeRow).where(ReminderSnoozeRow.user_id == user_id(me))
            )
        ).all()
        assert len(rows) == 1
        wait = rows[0].fire_at - dt.datetime.now(dt.UTC)
        assert dt.timedelta(minutes=9) < wait <= dt.timedelta(minutes=10)
        # Ten minutes pass.
        await session.execute(
            update(ReminderSnoozeRow)
            .where(ReminderSnoozeRow.id == rows[0].id)
            .values(fire_at=dt.datetime.now(dt.UTC) - dt.timedelta(minutes=1))
        )
    push.sent.clear()
    await client.post("/api/cron/reminders", headers=cron)
    [again] = [m for m in push.sent if m.title == "Stand-up"]
    assert again.body == first.body
    assert again.snooze and again.snooze != first.snooze  # can be snoozed again


async def test_done_ticks_the_todo_or_habit_from_the_lock_screen(
    client: AsyncClient, new_user: NewUser, secrets: None, push: FakePush, bot: FakeBot
) -> None:
    me = await new_user()
    profile = (await client.get("/api/me", headers=me)).json()
    await subscribe(client, me, "https://push.example/done")
    now = dt.datetime.now(ZoneInfo(profile["timezone"])).replace(second=0, microsecond=0)
    if (now + dt.timedelta(minutes=5)).date() != now.date():
        pytest.skip("the reminder would be tomorrow's")
    soon = now + dt.timedelta(minutes=5)
    async with db.get_sessionmaker()() as session, session.begin():
        uid = user_id(me)
        session.add(
            TodoRow(user_id=uid, title="Pay rent", date=soon.date(), time=soon.time(), source="own")
        )
        session.add(
            HabitRow(user_id=uid, name="Meditate", remind_at=soon.time(), start_date=now.date())
        )
    cron = {"Authorization": "Bearer cron-test"}
    await client.post("/api/cron/reminders", headers=cron)
    rent = next(m for m in push.sent if m.title == "Pay rent")
    habit = next(m for m in push.sent if m.title == "Meditate")
    assert rent.done and habit.done

    res = await client.post("/api/reminders/done", json={"token": rent.snooze})
    assert res.status_code == 200 and res.json() == {"done": True}
    day = {"date": soon.date().isoformat()}
    [todo] = (await client.get("/api/todos", headers=me, params=day)).json()["items"]
    assert todo["done"]
    again = await client.post("/api/reminders/done", json={"token": rent.snooze})
    assert again.json() == {"done": False}  # already ticked: nothing changes
    forged = rent.snooze[:-2] + ("AA" if not rent.snooze.endswith("AA") else "BB")
    assert (await client.post("/api/reminders/done", json={"token": forged})).status_code == 403

    # Snooze the habit, let the snooze fire, then tick it from the second notification.
    assert (
        await client.post("/api/reminders/snooze", json={"token": habit.snooze})
    ).status_code == 204
    async with db.get_sessionmaker()() as session, session.begin():
        await session.execute(
            update(ReminderSnoozeRow)
            .where(ReminderSnoozeRow.user_id == user_id(me))
            .values(fire_at=dt.datetime.now(dt.UTC) - dt.timedelta(minutes=1))
        )
    push.sent.clear()
    await client.post("/api/cron/reminders", headers=cron)
    [snoozed] = [m for m in push.sent if m.title == "Meditate"]
    assert snoozed.done
    res = await client.post("/api/reminders/done", json={"token": snoozed.snooze})
    assert res.json() == {"done": True}
    async with db.get_sessionmaker()() as session:
        logs = (
            await session.scalars(
                select(HabitLogRow.log_date).where(HabitLogRow.user_id == user_id(me))
            )
        ).all()
    assert logs == [now.date()]  # ticked for the reminder's day


async def test_evening_nudge_says_what_is_still_open(
    client: AsyncClient, new_user: NewUser, secrets: None, push: FakePush, bot: FakeBot
) -> None:
    busy, calm = await new_user(), await new_user()
    profile = (await client.get("/api/me", headers=busy)).json()
    now = dt.datetime.now(ZoneInfo(profile["timezone"]))
    if now.hour < 5 or now.hour == 23:
        pytest.skip("near midnight, bedtime falls on another day")
    # Bedtime 28 minutes from now: its reminder (30 minutes before) was due 2 minutes ago.
    bed = (now + dt.timedelta(minutes=28)).time().replace(second=0, microsecond=0)
    for me in (busy, calm):
        mine = (await client.get("/api/me", headers=me)).json()
        mine["targets"]["bedtime"] = bed.isoformat()
        await client.put("/api/me", headers=me, json=mine)
        await subscribe(client, me, f"https://push.example/evening-{user_id(me)}")
    async with db.get_sessionmaker()() as session, session.begin():
        session.add(TodoRow(user_id=user_id(busy), title="Email", date=now.date(), source="own"))
        session.add(JournalEntryRow(user_id=user_id(calm), entry_date=now.date(), mood=4))
    await client.post("/api/cron/reminders", headers={"Authorization": "Bearer cron-test"})
    titles = {m.title: m for m in push.sent}
    nudge = titles["Close the day? Bedtime in 30 min"]
    assert nudge.body == "1 to-do open · journal not written."
    assert nudge.url == "/close-day"
    assert titles["Bedtime in 30 minutes"].body == "Time to wind down."  # nothing open
    assert len(push.sent) == 2  # one push each, not a bedtime push plus a nudge


class FakeWeather:
    async def fetch(self, lat: float, lng: float, timezone: str) -> dict[str, Any]:
        return {
            "current": {"temperature_2m": 24.4, "weather_code": 0},
            "daily": {"temperature_2m_max": [31.0], "temperature_2m_min": [17.2]},
        }


async def test_morning_brief_comes_at_wake_up_time(
    client: AsyncClient, new_user: NewUser, secrets: None, push: FakePush, bot: FakeBot
) -> None:
    me = await new_user()
    profile = (await client.get("/api/me", headers=me)).json()
    now = dt.datetime.now(ZoneInfo(profile["timezone"]))
    if now.hour == 0 and now.minute < 5:
        pytest.skip("wake-up two minutes ago would be yesterday")
    wake = (now - dt.timedelta(minutes=2)).time().replace(second=0, microsecond=0)
    profile.update(display_name="Parth", city="Ahmedabad")
    profile["targets"]["wake_time"] = wake.isoformat()
    await client.put("/api/me", headers=me, json=profile)
    await subscribe(client, me, "https://push.example/brief")
    async with db.get_sessionmaker()() as session, session.begin():
        session.add(TodoRow(user_id=user_id(me), title="Ship it", date=now.date(), source="own"))
    app.dependency_overrides[get_weather_source] = FakeWeather
    try:
        await client.post("/api/cron/reminders", headers={"Authorization": "Bearer cron-test"})
    finally:
        app.dependency_overrides.pop(get_weather_source, None)
    [brief] = [m for m in push.sent if m.title == "Good morning, Parth"]
    lines = brief.body.split("\n")
    assert lines[0] == "Clear sky, 24° now (low 17°, high 31°) in Ahmedabad"
    assert lines[1] == "1 to-do: Ship it"
    assert brief.snooze is None  # a summary, not a task


async def test_focus_alarm_pushes_when_the_session_ends(
    client: AsyncClient, new_user: NewUser, secrets: None, push: FakePush, bot: FakeBot
) -> None:
    me = await new_user()
    await client.get("/api/me", headers=me)  # the app makes the profile on first open
    await subscribe(client, me, "https://push.example/focus")
    now = dt.datetime.now(dt.UTC)
    soon = {"fire_at": (now + dt.timedelta(minutes=25)).isoformat(), "title": "Focus done"}
    assert (await client.put("/api/pomodoro/alarm", json=soon, headers=me)).status_code == 204
    # Resumed after a pause: the new end replaces the old one.
    later = {**soon, "fire_at": (now + dt.timedelta(minutes=27)).isoformat(), "body": "Break next"}
    assert (await client.put("/api/pomodoro/alarm", json=later, headers=me)).status_code == 204
    for bad in (
        {**soon, "fire_at": (now - dt.timedelta(minutes=1)).isoformat()},  # already past
        {**soon, "fire_at": (now + dt.timedelta(hours=5)).isoformat()},  # too far
        {**soon, "fire_at": "2030-01-01T10:00:00"},  # no time zone
    ):
        assert (await client.put("/api/pomodoro/alarm", json=bad, headers=me)).status_code == 422

    cron = {"Authorization": "Bearer cron-test"}
    assert (await client.post("/api/cron/alarms", headers=cron)).json()["sent"] == 0  # not yet
    async with db.get_sessionmaker()() as session, session.begin():
        await session.execute(
            update(FocusAlarmRow)
            .where(FocusAlarmRow.user_id == user_id(me))
            .values(fire_at=dt.datetime.now(dt.UTC) - dt.timedelta(seconds=3))
        )
    assert (await client.post("/api/cron/alarms", headers=cron)).json()["sent"] == 1
    [note] = [m for m in push.sent if m.title == "Focus done"]
    assert (note.body, note.tag, note.url, note.snooze) == (
        "Break next",
        "focus-timer",
        "/focus",
        None,
    )
    push.sent.clear()
    assert (await client.post("/api/cron/alarms", headers=cron)).json()["sent"] == 0  # once

    # Paused or stopped: nothing goes out. Very late (the cron was down): dropped, not sent.
    await client.put("/api/pomodoro/alarm", json=soon, headers=me)
    assert (await client.delete("/api/pomodoro/alarm", headers=me)).status_code == 204
    await client.put("/api/pomodoro/alarm", json=soon, headers=me)
    async with db.get_sessionmaker()() as session, session.begin():
        await session.execute(
            update(FocusAlarmRow)
            .where(FocusAlarmRow.user_id == user_id(me))
            .values(fire_at=dt.datetime.now(dt.UTC) - dt.timedelta(hours=1))
        )
    assert (await client.post("/api/cron/alarms", headers=cron)).json() == {"sent": 0, "dropped": 1}
    assert not push.sent
    assert (await client.post("/api/cron/alarms")).status_code == 401


# ---------- telegram ----------


async def hook(client: AsyncClient, update_id: int, text: str, chat: int = 777) -> int:
    body = {"update_id": update_id, "message": {"chat": {"id": chat}, "text": text}}
    headers = {"X-Telegram-Bot-Api-Secret-Token": "tg-test"}
    return (await client.post("/api/telegram/webhook", json=body, headers=headers)).status_code


async def test_webhook_checks_the_secret(client: AsyncClient, secrets: None, bot: FakeBot) -> None:
    body = {"update_id": 1, "message": {"chat": {"id": 1}, "text": "hi"}}
    assert (await client.post("/api/telegram/webhook", json=body)).status_code == 401
    wrong = {"X-Telegram-Bot-Api-Secret-Token": "nope"}
    assert (await client.post("/api/telegram/webhook", json=body, headers=wrong)).status_code == 401
    assert bot.sent == []


async def test_link_quick_add_today_and_done(
    client: AsyncClient, new_user: NewUser, secrets: None, bot: FakeBot
) -> None:
    me = await new_user()
    await client.get("/api/me", headers=me)
    chat = 900_000 + user_id(me).int % 100_000
    base = user_id(me).int % 10**9 * 10

    assert await hook(client, base + 1, "hello", chat) == 204
    assert "link this chat" in bot.sent[-1][1]

    code = (await client.post("/api/telegram/link-code", headers=me)).json()["code"]
    await hook(client, base + 2, f"/start {code}", chat)
    assert bot.sent[-1][1].startswith("Linked")
    assert (await client.get("/api/telegram", headers=me)).json()["linked"] is True

    await hook(client, base + 3, "Call Rahul 7pm", chat)
    assert "Call Rahul" in bot.sent[-1][1]
    count = len(bot.sent)
    await hook(client, base + 3, "Call Rahul 7pm", chat)  # Telegram retry: ignored
    assert len(bot.sent) == count

    await hook(client, base + 4, "/today", chat)
    assert "1. Call Rahul" in bot.sent[-1][1]
    await hook(client, base + 5, "/done 1", chat)
    assert bot.sent[-1][1].startswith("Done: Call Rahul")
    await hook(client, base + 6, "/done 9", chat)
    assert "no item 9" in bot.sent[-1][1]

    await hook(client, base + 7, f"/start {code}", chat)  # used codes don't work twice
    assert "expired" in bot.sent[-1][1]

    assert (await client.delete("/api/telegram/link", headers=me)).status_code == 204
    assert (await client.get("/api/telegram", headers=me)).json()["linked"] is False
