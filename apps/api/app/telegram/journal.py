"""The journal from Telegram: reply to tonight's reminder, or /journal <a line> (SPEC 3.15)."""

import re
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.journal.schemas import JournalWrite
from app.journal.service import JournalService
from app.profiles.models import ProfileRow

JOURNAL_TITLE = "Tonight's journal"
JOURNAL_HINT = 'Reply to this message to write it here. "mood 4" sets the mood (1 to 5).'
MAX_ANSWER = 5000
NIGHT_ENDS = timedelta(hours=4)  # before 4 am still belongs to the day before
_MOOD = re.compile(r"\bmood\s*[:=]?\s*([1-5])\b(?:\s*/\s*5)?[.,;]?", re.IGNORECASE)


def split_mood(text: str) -> tuple[str, int | None]:
    """ "Good day. mood 4" -> ("Good day.", 4)"""
    found = _MOOD.search(text)
    if found is None:
        return text.strip(), None
    rest = text[: found.start()] + text[found.end() :]
    return re.sub(r"[ \t]{2,}", " ", rest).strip(), int(found[1])


def journal_day(at: datetime, tz: ZoneInfo) -> date:
    return (at.astimezone(tz) - NIGHT_ENDS).date()


def reminder_time(message: dict[str, Any]) -> datetime | None:
    """When the journal reminder this message replies to was sent; None for anything else."""
    original = message.get("reply_to_message")
    if not isinstance(original, dict) or not (original.get("from") or {}).get("is_bot"):
        return None
    if not str(original.get("text") or "").startswith(f"⏰ {JOURNAL_TITLE}"):
        return None
    sent = original.get("date")
    return datetime.fromtimestamp(sent, UTC) if isinstance(sent, int) else datetime.now(UTC)


async def write_journal(session: AsyncSession, profile: ProfileRow, day: date, text: str) -> str:
    """Add the text to the day's "what went well"; never replaces what's there."""
    line, mood = split_mood(text)
    tz = ZoneInfo(profile.timezone)
    service = JournalService(session, profile.user_id, datetime.now(tz).date(), 1)
    changes: dict[str, Any] = {}
    if line:
        before = (await service.get(day)).good
        changes["good"] = f"{before}\n{line}".strip()
        if len(changes["good"]) > MAX_ANSWER:
            return "That's longer than the journal keeps. Open Dinacharya to write it."
    if mood is not None:
        changes["mood"] = mood
    if not changes:
        return 'Send a line about your day, and "mood 4" if you like.'
    await service.write(day, JournalWrite(**changes))
    saved = " and ".join(p for p in ("your line" if line else "", "mood" if mood else "") if p)
    return f"Journal for {day:%a %d %b}: saved {saved}."
