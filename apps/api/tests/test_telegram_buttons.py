"""Telegram: Done / Snooze / Tomorrow buttons under reminders, and the weekly backup."""

import datetime as dt
import json
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from httpx import AsyncClient
from sqlalchemy import select, update

from app.core import db
from app.profiles.models import ProfileRow
from app.reminders.deliver import Deliverer, telegram_text
from app.reminders.models import NotificationLogRow, ReminderSnoozeRow
from app.reminders.registry import Due
from app.telegram.backup import weekly_backup
from app.telegram.journal import JOURNAL_TITLE, split_mood
from app.todos.models import TodoRow
from app.wellbeing.models import DailyLogRow
from tests.conftest import Headers, NewUser
from tests.test_reminders import (  # noqa: F401
    FakeBot,
    FakePush,
    bot,
    push,
    secrets,
    subscribe,
    user_id,
)

pytestmark = pytest.mark.anyio
HEADERS = {"X-Telegram-Bot-Api-Secret-Token": "tg-test"}


async def linked(client: AsyncClient, me: Headers) -> int:
    await client.get("/api/me", headers=me)
    chat = 500_000 + user_id(me).int % 100_000
    async with db.get_sessionmaker()() as s, s.begin():
        await s.execute(
            update(ProfileRow)
            .where(ProfileRow.user_id == user_id(me))
            .values(telegram_chat_id=chat)
        )
    return chat


async def tap(client: AsyncClient, update_id: int, chat: int, data: str, text: str = "") -> None:
    body: dict[str, Any] = {
        "update_id": update_id,
        "callback_query": {
            "id": f"q{update_id}",
            "data": data,
            "message": {"message_id": 42, "chat": {"id": chat}, "text": text},
        },
    }
    r = await client.post("/api/telegram/webhook", json=body, headers=HEADERS)
    assert r.status_code == 204


async def remind(client: AsyncClient, me: Headers, title: str) -> TodoRow:
    """A timed own to-do due in 5 minutes, then a cron run that reminds about it."""
    tz = ZoneInfo((await client.get("/api/me", headers=me)).json()["timezone"])
    local = dt.datetime.now(tz) + dt.timedelta(minutes=5)
    todo = TodoRow(
        user_id=user_id(me),
        title=title,
        date=local.date(),
        time=local.time().replace(second=0, microsecond=0),
        source="own",
    )
    async with db.get_sessionmaker()() as s, s.begin():
        s.add(todo)
    await client.post("/api/cron/reminders", headers={"Authorization": "Bearer cron-test"})
    return todo


async def test_reminder_buttons_tick_snooze_and_move(
    client: AsyncClient,
    new_user: NewUser,
    secrets: None,  # noqa: F811  (fixtures from test_reminders)
    push: FakePush,  # noqa: F811
    bot: FakeBot,  # noqa: F811
) -> None:
    me = await new_user()
    chat = await linked(client, me)
    todo = await remind(client, me, "Pay rent")
    i = next(n for n, (c, text) in enumerate(bot.sent) if c == chat and "Pay rent" in text)
    labels = [label for label, _ in bot.buttons[i]]
    assert labels == ["✓ Done", "Snooze 10 min", "Tomorrow →"]
    data = {label: d for label, d in bot.buttons[i]}
    base = user_id(me).int % 10**9 * 10

    await tap(client, base + 1, chat, data["Snooze 10 min"], bot.sent[i][1])
    assert bot.answers[-1] == "I'll remind you again in 10 minutes" and bot.cleared == [42]
    async with db.get_sessionmaker()() as s:
        snooze = await s.scalar(
            select(ReminderSnoozeRow).where(ReminderSnoozeRow.user_id == user_id(me))
        )
        assert snooze is not None and (snooze.title, snooze.source) == ("Pay rent", "todo")

    other = await new_user()
    other_chat = await linked(client, other)
    await tap(client, base + 2, other_chat, data["✓ Done"])  # someone else's reminder
    assert "too old" in bot.answers[-1]
    await tap(client, base + 3, 1, data["✓ Done"])  # a chat that isn't linked
    assert "isn't linked" in bot.answers[-1]

    await tap(client, base + 4, chat, data["Tomorrow →"])
    assert bot.answers[-1] == "Moved to tomorrow"
    await tap(client, base + 5, chat, data["✓ Done"])
    assert bot.answers[-1] == "Ticked ✓"
    async with db.get_sessionmaker()() as s:
        row = await s.get(TodoRow, todo.id)
        assert row is not None and row.done_at is not None and row.times_moved == 1
    await tap(client, base + 6, chat, data["✓ Done"])
    assert bot.answers[-1] == "Already done, or it's gone"


async def test_weekly_backup_goes_out_once_on_sunday_night(
    client: AsyncClient,
    new_user: NewUser,
    bot: FakeBot,  # noqa: F811
) -> None:
    me = await new_user()
    chat = await linked(client, me)
    await client.post("/api/todos", headers=me, json={"title": "Back me up"})
    ist = ZoneInfo("Asia/Kolkata")
    sunday = dt.datetime(2026, 12, 20, 21, 2, tzinfo=ist)
    async with db.get_sessionmaker()() as s, s.begin():
        profile = await s.scalar(select(ProfileRow).where(ProfileRow.user_id == user_id(me)))
        assert profile is not None
        window = dt.timedelta(minutes=5)
        assert not await weekly_backup(
            s, profile, sunday - window - dt.timedelta(days=1), sunday - dt.timedelta(days=1), bot
        )
        assert await weekly_backup(s, profile, sunday - window, sunday, bot)
        assert not await weekly_backup(s, profile, sunday - window, sunday, bot)  # once
        logged = await s.scalar(
            select(NotificationLogRow.channels).where(
                NotificationLogRow.user_id == user_id(me), NotificationLogRow.source == "backup"
            )
        )
        assert logged == "telegram"
    [(to, name, content)] = bot.files
    assert (to, name) == (chat, "dinacharya-2026-12-20.json")
    data = json.loads(content)
    assert any(t["title"] == "Back me up" for t in data["tables"]["todos"])


async def test_a_glass_of_water_counts_once_per_reminder(
    client: AsyncClient,
    new_user: NewUser,
    secrets: None,  # noqa: F811
    push: FakePush,  # noqa: F811
    bot: FakeBot,  # noqa: F811
) -> None:
    me = await new_user()
    chat = await linked(client, me)
    await subscribe(client, me, f"https://push.example/{chat}")
    at = dt.datetime.now(dt.UTC).replace(microsecond=0)
    async with db.get_sessionmaker()() as s, s.begin():
        profile = await s.scalar(select(ProfileRow).where(ProfileRow.user_id == user_id(me)))
        assert profile is not None
        water = Due("water", profile.user_id, at, 0, "Water", "2 of 8 glasses", "/health")
        assert await Deliverer(s, push, bot).deliver(profile, water)
        day = at.astimezone(ZoneInfo(profile.timezone)).date()
    message = push.sent[-1]
    assert (message.done, bot.buttons[-1][0][0]) == ("+1 glass", "+1 glass")

    async def glasses() -> int:
        async with db.get_sessionmaker()() as s:
            n = await s.scalar(
                select(DailyLogRow.water).where(
                    DailyLogRow.user_id == user_id(me), DailyLogRow.log_date == day
                )
            )
            return n or 0

    token = {"token": message.snooze}
    assert (await client.post("/api/reminders/done", json=token)).json() == {"done": True}
    assert (await client.post("/api/reminders/done", json=token)).json() == {"done": False}
    await tap(client, user_id(me).int % 10**9 * 10 + 1, chat, bot.buttons[-1][0][1])
    assert bot.answers[-1] == "That glass is already counted"  # same reminder, other device
    assert await glasses() == 1


def test_mood_in_a_journal_line() -> None:
    assert split_mood("Good day. mood 4") == ("Good day.", 4)
    assert split_mood("Mood: 2/5, slept badly") == ("slept badly", 2)
    assert split_mood("mood 5") == ("", 5)
    assert split_mood("Shipped 3 features, in a good mood") == (
        "Shipped 3 features, in a good mood",
        None,
    )


async def test_replying_to_the_journal_reminder_writes_it(
    client: AsyncClient,
    new_user: NewUser,
    secrets: None,  # noqa: F811
    bot: FakeBot,  # noqa: F811
) -> None:
    me = await new_user()
    chat = await linked(client, me)
    base = user_id(me).int % 10**9 * 10
    tz = ZoneInfo("Asia/Kolkata")
    yesterday = dt.datetime.now(tz).date() - dt.timedelta(days=1)
    sent = dt.datetime.combine(yesterday, dt.time(21, 30), tz)
    due = Due("journal", user_id(me), sent, 0, JOURNAL_TITLE, "Five short questions.", "/journal")
    text = telegram_text(due)
    assert "Reply to this message" in text

    async def say(n: int, words: str, original: str | None) -> str:
        message: dict[str, Any] = {"chat": {"id": chat}, "text": words}
        if original is not None:
            message["reply_to_message"] = {
                "from": {"is_bot": True},
                "text": original,
                "date": int(sent.timestamp()),
            }
        body = {"update_id": base + n, "message": message}
        r = await client.post("/api/telegram/webhook", json=body, headers=HEADERS)
        assert r.status_code == 204
        return bot.sent[-1][1]

    # Answered the next morning, it still belongs to the reminder's day.
    assert "saved your line and mood" in await say(1, "Shipped the calendar. mood 4", text)
    await say(2, "Walked home", text)
    entry = (await client.get(f"/api/journal/day/{yesterday}", headers=me)).json()
    assert (entry["good"], entry["mood"]) == ("Shipped the calendar.\nWalked home", 4)
    assert (await say(3, "Buy milk", "⏰ Pay rent\nToday")).startswith("Saved to your Inbox")
    assert "saved your line" in await say(4, "/journal Quiet day", None)
