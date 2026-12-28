"""Year in review: one year's numbers from tables that already exist."""

from collections import Counter
from datetime import UTC, date, datetime, time
from decimal import Decimal
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.gita.models import GitaReadRow
from app.habits.models import HabitLogRow, HabitRow
from app.journal.models import JournalEntryRow
from app.library.models import BookRow, ReadingLogRow
from app.manifest.models import ManifestationRow, ManifestDayRow
from app.manifest.service import is_complete
from app.money import maths
from app.money.summary import by_category, month_totals
from app.pomodoro.models import PomodoroSessionRow
from app.review.schemas import BestDay, CameTrue, Named, Spend, YearReview
from app.todos.models import TodoRow

TOP = 3


def first_line(text: str) -> str:
    return next((line.strip() for line in text.splitlines() if line.strip()), "")[:200]


async def year_review(
    session: AsyncSession, user_id: UUID, year: int, today: date, tz: ZoneInfo
) -> YearReview:
    start, end = date(year, 1, 1), date(year, 12, 31)
    lo, hi = datetime.combine(start, time(), tz), datetime.combine(end, time.max, tz)

    sessions = list(
        await session.scalars(
            select(PomodoroSessionRow).where(
                PomodoroSessionRow.user_id == user_id,
                PomodoroSessionRow.kind == "focus",
                PomodoroSessionRow.started_at.between(lo, hi),
            )
        )
    )
    by_month: Counter[int] = Counter()
    for s in sessions:
        by_month[s.started_at.astimezone(tz).month] += s.minutes
    focus_minutes = sum(by_month.values())

    todos_done = await session.scalar(
        select(func.count()).where(
            TodoRow.user_id == user_id,
            TodoRow.date.between(start, end),
            TodoRow.done_at.is_not(None),
        )
    )

    habit_rows = (
        await session.execute(
            select(HabitRow.name, func.count())
            .join(HabitLogRow, HabitLogRow.habit_id == HabitRow.id)
            .where(
                HabitRow.user_id == user_id,
                HabitLogRow.log_date.between(start, end),
                HabitLogRow.count > 0,
            )
            .group_by(HabitRow.id, HabitRow.name)
            .order_by(func.count().desc(), HabitRow.name)
        )
    ).all()

    entries = list(
        await session.scalars(
            select(JournalEntryRow)
            .where(
                JournalEntryRow.user_id == user_id,
                JournalEntryRow.entry_date.between(start, end),
            )
            .order_by(JournalEntryRow.entry_date.desc())
        )
    )
    moods = [e.mood for e in entries if e.mood is not None]
    best = [
        BestDay(date=e.entry_date, good=first_line(e.good))
        for e in entries
        if e.mood == 5 and first_line(e.good)
    ][:TOP]

    totals = await month_totals(session, user_id, start, end)
    spent_total = totals.get("expense", Decimal(0))
    earned = totals.get("income", Decimal(0))
    categories = [c for c in await by_category(session, user_id, start, end) if c.spent][:TOP]

    books = list(
        await session.scalars(
            select(BookRow.title)
            .where(BookRow.user_id == user_id, BookRow.finished_on.between(start, end))
            .order_by(BookRow.finished_on)
        )
    )
    pages = await session.scalar(
        select(func.coalesce(func.sum(ReadingLogRow.pages), 0)).where(
            ReadingLogRow.user_id == user_id, ReadingLogRow.log_date.between(start, end)
        )
    )
    shlokas = await session.scalar(
        select(func.count()).where(
            GitaReadRow.user_id == user_id, GitaReadRow.read_on.between(start, end)
        )
    )
    days = await session.scalars(
        select(ManifestDayRow).where(
            ManifestDayRow.user_id == user_id, ManifestDayRow.day.between(start, end)
        )
    )
    came_true = await session.execute(
        select(ManifestationRow.body, ManifestationRow.manifested_at)
        .where(
            ManifestationRow.user_id == user_id,
            ManifestationRow.manifested_at.between(lo.astimezone(UTC), hi.astimezone(UTC)),
        )
        .order_by(ManifestationRow.manifested_at)
    )

    return YearReview(
        year=year,
        complete=today > end,
        focus_minutes=focus_minutes,
        focus_sessions=len(sessions),
        best_focus_month=by_month.most_common(1)[0][0] if by_month else None,
        todos_done=todos_done or 0,
        habit_checkins=sum(n for _, n in habit_rows),
        top_habits=[Named(name=name, count=n) for name, n in habit_rows[:TOP]],
        journal_entries=len(entries),
        average_mood=round(sum(moods) / len(moods), 1) if moods else None,
        best_days=best,
        spent=spent_total,
        earned=earned,
        saved_percent=maths.saved_percent(earned, spent_total),
        top_categories=[Spend(name=c.name, amount=c.spent) for c in categories],
        books_finished=books,
        pages_read=int(pages or 0),
        shlokas_read=shlokas or 0,
        three_six_nine_days=sum(1 for d in days if is_complete(d)),
        manifested=[
            CameTrue(body=b[:300], date=at.astimezone(tz).date()) for b, at in came_true if at
        ],
    )
