"""The weekly backup to Storage: every Sunday at 9 pm, or at the next run after it.

It asks "has the latest Sunday been saved?" rather than "is it 9 pm now?", so a missed
cron run doesn't lose a week. A failed upload waits for the daily watch to try again."""

import json
from datetime import date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.backup.service import export_data
from app.backup.store import KEEP, BackupStore
from app.profiles.models import ProfileRow
from app.reminders.models import NotificationLogRow

AT = time(21, 0)
SOURCE = "store"


def file_name(day: date) -> str:
    return f"dinacharya-{day.isoformat()}.json"


def latest_slot(now: datetime, tz: ZoneInfo) -> datetime:
    """The most recent Sunday 9 pm in the user's time zone."""
    local = now.astimezone(tz)
    sunday = local.date() - timedelta(days=local.isoweekday() % 7)
    slot = datetime.combine(sunday, AT, tz)
    return slot if slot <= local else datetime.combine(sunday - timedelta(days=7), AT, tz)


async def save_backup(session: AsyncSession, user_id: UUID, day: date, store: BackupStore) -> bool:
    """Upload everything as `day`'s file, then drop all but the newest 8."""
    data = await export_data(session, user_id)
    content = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    if not await store.put(user_id, file_name(day), content):
        return False
    old = [name for name, _, _ in (await store.files(user_id))[KEEP:]]
    if old:
        await store.delete(user_id, old)
    return True


async def weekly_store(
    session: AsyncSession,
    profile: ProfileRow,
    now: datetime,
    store: BackupStore,
    retry_failed: bool = False,
) -> bool:
    if not store.enabled:
        return False
    slot = latest_slot(now, ZoneInfo(profile.timezone))
    log = await session.scalar(
        select(NotificationLogRow).where(
            NotificationLogRow.user_id == profile.user_id,
            NotificationLogRow.source == SOURCE,
            NotificationLogRow.occurrence == slot,
        )
    )
    if log is not None and not (retry_failed and log.channels == "failed"):
        return False
    saved = await save_backup(session, profile.user_id, slot.date(), store)
    if log is None:
        log = NotificationLogRow(
            user_id=profile.user_id,
            source=SOURCE,
            source_id=profile.user_id,
            occurrence=slot,
            offset_min=0,
        )
        session.add(log)
    log.channels = "stored" if saved else "failed"
    await session.flush()
    return saved
