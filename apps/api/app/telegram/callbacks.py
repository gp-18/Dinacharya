"""Buttons under Telegram reminders: Done, Snooze 10 min, Tomorrow.

The callback data is "<action>:<notification log id>". It's trusted only because it comes
from the chat linked to that log row's user (Telegram signs the webhook with our secret)."""

import hashlib
from datetime import UTC, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.profiles.models import ProfileRow
from app.reminders.actions import do_done, todo_to_tomorrow
from app.reminders.models import NotificationLogRow, ReminderSnoozeRow
from app.reminders.snooze import DONE_LABELS, snooze_until
from app.telegram.journal import JOURNAL_HINT

URLS = {"todo": "/today", "habit": "/habits", "water": "/health", "journal": "/journal"}
EXPIRED = "This reminder is too old to change from here. Open Dinacharya."


def _text_parts(text: str) -> tuple[str, str]:
    """Title and body back out of "⏰ title\\nbody"."""
    title, _, body = text.removeprefix("⏰").strip().partition("\n")
    body = body.replace(JOURNAL_HINT, "")
    return title.strip()[:200] or "Reminder", body.strip()[:500]


async def handle_callback(
    session: AsyncSession, profile: ProfileRow, data: str, message_text: str
) -> tuple[str, bool]:
    """What to tell the user, and whether the buttons have done their job."""
    action, _, raw_id = data.partition(":")
    try:
        log_id = UUID(raw_id)
    except ValueError:
        return EXPIRED, False
    log = await session.scalar(
        select(NotificationLogRow).where(
            NotificationLogRow.id == log_id, NotificationLogRow.user_id == profile.user_id
        )
    )
    now = datetime.now(UTC)
    if log is None or log.created_at < now - timedelta(days=2):
        return EXPIRED, True
    source, source_id = log.source, log.source_id
    if source == "snooze":  # a snoozed or held reminder: act on what it was about
        snoozed = await session.get(ReminderSnoozeRow, source_id)
        if snoozed is None or snoozed.user_id != profile.user_id:
            return EXPIRED, True
        source, source_id = snoozed.source, snoozed.source_id
    tz = ZoneInfo(profile.timezone)
    today = now.astimezone(tz).date()

    if action == "d" and source in DONE_LABELS:
        ticked = await do_done(session, profile.user_id, source, source_id, log.occurrence, tz)
        if source == "water":
            return ("One more glass 💧" if ticked else "That glass is already counted"), True
        return ("Ticked ✓" if ticked else "Already done, or it's gone"), True
    if action == "t" and source == "todo":
        moved = await todo_to_tomorrow(session, profile.user_id, source_id, today)
        return ("Moved to tomorrow" if moved else "Couldn't move it (done, or from a goal)"), True
    if action == "s":
        title, body = _text_parts(message_text)
        await session.execute(
            delete(ReminderSnoozeRow).where(
                ReminderSnoozeRow.user_id == profile.user_id,
                ReminderSnoozeRow.fire_at < now - timedelta(days=1),
            )
        )
        await session.execute(
            insert(ReminderSnoozeRow)
            .values(
                user_id=profile.user_id,
                token_hash=hashlib.sha256(f"tg:{log_id}".encode()).hexdigest(),
                source=source[:20],
                source_id=source_id,
                title=title,
                body=body,
                url=f"/routine?id={source_id}"
                if source == "routine"
                else URLS.get(source, "/today"),
                fire_at=snooze_until(now),
            )
            .on_conflict_do_nothing(index_elements=[ReminderSnoozeRow.token_hash])
        )
        return "I'll remind you again in 10 minutes", True
    return EXPIRED, False
