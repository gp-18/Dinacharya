"""The weekly backup on Telegram: every Sunday at 9 pm, all your data as one JSON file.

The same file as Settings → Data → Export, so Settings → Data → Import restores it. It's
logged like a reminder, so each Sunday's file goes out once."""

import json
from datetime import datetime, time
from uuid import uuid5
from zoneinfo import ZoneInfo

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.backup.service import export_data
from app.profiles.models import ProfileRow
from app.reminders.models import NotificationLogRow
from app.reminders.policy import notify_of
from app.telegram.client import TelegramClient

AT = time(21, 0)
SUNDAY = 6
MAX_BYTES = 45 * 1024 * 1024  # Telegram bots can send files up to 50 MB
CAPTION = (
    "Your weekly Dinacharya backup. Keep it somewhere safe: Settings → Data → Import "
    "brings everything back."
)


async def weekly_backup(
    session: AsyncSession, profile: ProfileRow, lo: datetime, hi: datetime, bot: TelegramClient
) -> bool:
    """Send this Sunday's file if 9 pm falls in (lo, hi]. True when it went out."""
    if not profile.telegram_chat_id or not notify_of(profile).backup:
        return False
    tz = ZoneInfo(profile.timezone)
    day = hi.astimezone(tz).date()
    at = datetime.combine(day, AT, tz)
    if day.weekday() != SUNDAY or not lo < at <= hi:
        return False
    log_id = await session.scalar(
        insert(NotificationLogRow)
        .values(
            user_id=profile.user_id,
            source="backup",
            source_id=uuid5(profile.user_id, f"backup:{day}"),
            occurrence=at,
            offset_min=0,
        )
        .on_conflict_do_nothing(constraint="notification_once")
        .returning(NotificationLogRow.id)
    )
    if log_id is None:
        return False
    data = await export_data(session, profile.user_id)
    content = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    if len(content) > MAX_BYTES:
        sent = await bot.send(
            profile.telegram_chat_id,
            "Your data is too big to send here this week. Export it from Settings → Data.",
        )
    else:
        sent = await bot.send_document(
            profile.telegram_chat_id, f"dinacharya-{day.isoformat()}.json", content, CAPTION
        )
    row = await session.get(NotificationLogRow, log_id)
    if row is not None:
        row.channels = "telegram" if sent else ""
    return sent
