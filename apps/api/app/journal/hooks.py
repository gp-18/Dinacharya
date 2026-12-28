"""The journal elsewhere: a note from a month ago, the nightly reminder, mood on Progress."""

from datetime import date, datetime, time
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.journal.models import JournalEntryRow
from app.journal.mood import word
from app.journal.service import JournalService
from app.progress.registry import Window, stat_source
from app.progress.schemas import Stat
from app.reminders.registry import Due, Tick, reminder_source
from app.today.attention import attention_source
from app.today.schemas import AttentionItem

NIGHTLY = time(21, 30)


@attention_source
async def note_from_past(session: AsyncSession, user_id: UUID, today: date) -> list[AttentionItem]:
    row = await JournalService(session, user_id, today, 1).note_from_past()
    if row is None:
        return []
    return [
        AttentionItem(
            title="A note from you, a month ago",
            meta=row.future_note.strip().splitlines()[0][:120],
            area="Journal",
            href=f"/journal?date={row.entry_date.isoformat()}",
            tone="violet",
        )
    ]


@reminder_source
async def nightly_journal(tick: Tick) -> list[Due]:
    today = tick.hi.astimezone(tick.tz).date()
    due = Due(
        source="journal",
        source_id=tick.user_id,
        occurrence=datetime.combine(today, NIGHTLY, tick.tz),
        offset=0,
        title="Tonight's journal",  # telegram/journal.py knows a reply by this title
        body="Five short questions and today's mood.",
        url="/journal",
    )
    if not tick.fires(due):
        return []
    exists = await tick.session.scalar(
        select(func.count()).where(
            JournalEntryRow.user_id == tick.user_id, JournalEntryRow.entry_date == today
        )
    )
    return [] if exists else [due]


@stat_source
async def average_mood(w: Window) -> list[Stat]:
    avg = await w.session.scalar(
        select(func.avg(JournalEntryRow.mood)).where(
            JournalEntryRow.user_id == w.user_id,
            JournalEntryRow.entry_date >= w.start,
            JournalEntryRow.entry_date <= w.end,
        )
    )
    if avg is None:
        return []
    value = round(float(avg), 1)
    return [Stat(key="mood", label="Average mood", value=f"{value}", meta=word(value) or "")]
