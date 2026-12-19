"""Journal entries, search and mood (SPEC 3.12)."""

from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import invalid
from app.habits.service import auto_tick
from app.journal import mood as m
from app.journal.models import JournalEntryRow
from app.journal.schemas import (
    DayMood,
    EntryPage,
    EntrySummary,
    JournalEntry,
    JournalWrite,
    MoodOverview,
    MoodPeriod,
    WeekMood,
)

ANSWERS = ("good", "bad", "improved", "thankful", "future_note")


def first_line(row: JournalEntryRow) -> str:
    for field in ANSWERS:
        text = (getattr(row, field) or "").strip()
        if text:
            return text.splitlines()[0][:140]
    return ""


def written(row: JournalEntryRow) -> bool:
    return any((getattr(row, f) or "").strip() for f in ANSWERS)


class JournalService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date, week_start: int) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today
        self.week_start = week_start

    async def _row(self, day: date) -> JournalEntryRow | None:
        row: JournalEntryRow | None = await self.session.scalar(
            select(JournalEntryRow).where(
                JournalEntryRow.user_id == self.user_id, JournalEntryRow.entry_date == day
            )
        )
        return row

    @staticmethod
    def _view(day: date, row: JournalEntryRow | None) -> JournalEntry:
        if row is None:
            return JournalEntry(
                date=day,
                exists=False,
                mood=None,
                good="",
                bad="",
                improved="",
                thankful="",
                future_note="",
            )
        return JournalEntry(
            date=day,
            exists=True,
            mood=row.mood,
            good=row.good,
            bad=row.bad,
            improved=row.improved,
            thankful=row.thankful,
            future_note=row.future_note,
        )

    async def get(self, day: date) -> JournalEntry:
        return self._view(day, await self._row(day))

    async def write(self, day: date, data: JournalWrite) -> JournalEntry:
        if day > self.today:
            raise invalid("You can't write about a day that hasn't come yet")
        changes = data.model_dump(exclude_unset=True)
        row = await self._row(day)
        if row is None:
            row = JournalEntryRow(user_id=self.user_id, entry_date=day)
            self.session.add(row)
        for key, value in changes.items():
            setattr(row, key, value.strip() if isinstance(value, str) else value)
        await self.session.flush()
        if not written(row) and row.mood is None:
            await self.session.delete(row)
            await self.session.flush()
            await auto_tick(self.session, self.user_id, "journal", day, done=False)
            return self._view(day, None)
        await auto_tick(self.session, self.user_id, "journal", day, done=written(row))
        return self._view(day, row)

    async def page(self, before: date | None, q: str | None, limit: int) -> EntryPage:
        stmt = select(JournalEntryRow).where(JournalEntryRow.user_id == self.user_id)
        if before:
            stmt = stmt.where(JournalEntryRow.entry_date < before)
        if q and q.strip():
            like = (
                "%" + q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
            )
            stmt = stmt.where(
                or_(*(getattr(JournalEntryRow, f).ilike(like, escape="\\") for f in ANSWERS))
            )
        rows = list(
            await self.session.scalars(
                stmt.order_by(JournalEntryRow.entry_date.desc()).limit(limit + 1)
            )
        )
        more = len(rows) > limit
        rows = rows[:limit]
        return EntryPage(
            items=[
                EntrySummary(date=r.entry_date, mood=r.mood, first_line=first_line(r)) for r in rows
            ],
            next_before=rows[-1].entry_date if more and rows else None,
        )

    async def _moods(self, start: date, end: date) -> dict[date, int]:
        rows = await self.session.execute(
            select(JournalEntryRow.entry_date, JournalEntryRow.mood).where(
                JournalEntryRow.user_id == self.user_id,
                JournalEntryRow.entry_date >= start,
                JournalEntryRow.entry_date <= end,
                JournalEntryRow.mood.is_not(None),
            )
        )
        return {d: mood for d, mood in rows if mood is not None}

    def _period(self, moods: dict[date, int], start: date, end: date) -> MoodPeriod:
        avg = m.average(moods, start, end)
        best, worst = m.best_and_worst(moods, start, end)
        days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
        return MoodPeriod(
            start=start,
            end=end,
            average=avg,
            word=m.word(avg),
            days=[DayMood(date=d, mood=moods.get(d)) for d in days],
            best=DayMood(date=best, mood=moods[best]) if best else None,
            worst=DayMood(date=worst, mood=moods[worst]) if worst else None,
        )

    async def overview(self, year: int | None = None) -> MoodOverview:
        year = year or self.today.year
        week = m.week_start(self.today, self.week_start)
        weeks_from = week - timedelta(weeks=7)
        month = self.today.replace(day=1)
        start = min(weeks_from, month, self.today - timedelta(days=29), date(year, 1, 1))
        end = max(self.today, date(year, 12, 31))
        moods = await self._moods(start, end)
        days_written = set(
            await self.session.scalars(
                select(JournalEntryRow.entry_date).where(
                    JournalEntryRow.user_id == self.user_id,
                    JournalEntryRow.entry_date >= self.today - timedelta(days=800),
                )
            )
        )
        total = await self.session.scalar(
            select(func.count()).where(JournalEntryRow.user_id == self.user_id)
        )
        next_month = (month + timedelta(days=32)).replace(day=1)
        return MoodOverview(
            week=self._period(moods, week, week + timedelta(days=6)),
            month=self._period(moods, month, next_month - timedelta(days=1)),
            last30=[
                DayMood(date=d, mood=moods.get(d))
                for d in (self.today - timedelta(days=29 - i) for i in range(30))
            ],
            weeks=[
                WeekMood(start=s, average=m.average(moods, s, s + timedelta(days=6)))
                for s in (weeks_from + timedelta(weeks=i) for i in range(8))
            ],
            year=[DayMood(date=d, mood=v) for d, v in sorted(moods.items()) if d.year == year],
            streak=m.streak(days_written, self.today),
            written_days=total or 0,
        )

    async def note_from_past(self) -> JournalEntryRow | None:
        """The entry from a month ago, if it left a note to the future."""
        from dateutil.relativedelta import relativedelta

        day = self.today - relativedelta(months=1)
        row = await self._row(day)
        return row if row and row.future_note.strip() else None
