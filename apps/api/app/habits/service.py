"""Habits: check-ins, streaks with freezes, auto-habits and CSV import (SPEC 3.8)."""

import csv
import io
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from dateutil import parser as dateparser
from sqlalchemy import and_, delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import Owned
from app.core.errors import invalid
from app.core.weeks import week_start
from app.habits import stats, timing
from app.habits.models import HabitFreezeRow, HabitLogRow, HabitRow, HabitSkipRow
from app.habits.schemas import (
    CheckIn,
    DayCount,
    Habit,
    HabitBoard,
    HabitCreate,
    HabitHistory,
    HabitImportResult,
    HabitUpdate,
    ReminderSuggestion,
)
from app.routines.models import RoutineRow

FREEZES_PER_MONTH = 2
SKIP_AHEAD_DAYS = 7
MAX_HABITS = 100
IMPORT_MAX_BYTES = 2_000_000
FALSY = {"", "0", "-1", "false", "no", "n", "x", "skip", "skipped"}


def rule_of(row: HabitRow) -> stats.Rule:
    return stats.Rule(
        frequency=row.frequency,
        target_count=row.target_count,
        weekdays=tuple(row.weekdays or ()),
        times_per_week=row.times_per_week,
        start=row.start_date,
    )


class HabitService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today
        self.rows = Owned(session, user_id, HabitRow, "Habit")

    async def _logs(self, ids: list[UUID], since: date) -> dict[UUID, list[tuple[date, int]]]:
        out: dict[UUID, list[tuple[date, int]]] = defaultdict(list)
        if not ids:
            return out
        rows = await self.session.execute(
            select(HabitLogRow.habit_id, HabitLogRow.log_date, HabitLogRow.count).where(
                HabitLogRow.user_id == self.user_id,
                HabitLogRow.habit_id.in_(ids),
                HabitLogRow.log_date >= since,
                HabitLogRow.log_date <= self.today,
            )
        )
        for habit_id, day, count in rows:
            out[habit_id].append((day, count))
        return out

    async def _days(
        self, model: type[HabitFreezeRow] | type[HabitSkipRow], ids: list[UUID], since: date
    ) -> dict[UUID, set[date]]:
        """Frozen or skipped days per habit, from `since` on (skips can be ahead)."""
        out: dict[UUID, set[date]] = defaultdict(set)
        if not ids:
            return out
        rows = await self.session.execute(
            select(model.habit_id, model.day).where(
                model.user_id == self.user_id, model.habit_id.in_(ids), model.day >= since
            )
        )
        for habit_id, day in rows:
            out[habit_id].add(day)
        return out

    async def _frozen(self, ids: list[UUID], since: date) -> dict[UUID, set[date]]:
        return await self._days(HabitFreezeRow, ids, since)

    async def _skipped(self, ids: list[UUID], since: date) -> dict[UUID, set[date]]:
        return await self._days(HabitSkipRow, ids, since)

    async def skipped_between(
        self, ids: list[UUID], start: date, end: date
    ) -> dict[UUID, set[date]]:
        days = await self._skipped(ids, start)
        return {habit_id: {d for d in found if d <= end} for habit_id, found in days.items()}

    def _view(
        self,
        row: HabitRow,
        logs: list[tuple[date, int]],
        frozen: set[date],
        skipped: set[date],
    ) -> Habit:
        s = stats.stats(logs, rule_of(row), frozen, self.today, frozenset(skipped))
        counts = dict(logs)
        sunday = week_start(self.today)
        return Habit(
            id=row.id,
            name=row.name,
            color=row.color,
            frequency=row.frequency,
            times_per_week=row.times_per_week,
            weekdays=list(row.weekdays or []),
            target_count=row.target_count,
            unit=row.unit,
            remind_at=row.remind_at,
            source=row.source,
            archived=row.archived,
            sort_order=row.sort_order,
            routine_id=row.routine_id,
            start_date=row.start_date,
            streak=s.streak,
            best_streak=s.best,
            streak_unit=s.unit,
            percent=s.percent,
            today_count=counts.get(self.today, 0),
            done_today=s.done_today,
            missed_yesterday=s.missed_yesterday,
            frozen_yesterday=(self.today - timedelta(days=1)) in frozen,
            skipped_today=self.today in skipped and not s.done_today,
            skips=sorted(d for d in skipped if d >= self.today),
            week=[
                DayCount(
                    date=sunday + timedelta(days=i), count=counts.get(sunday + timedelta(days=i), 0)
                )
                for i in range(7)
            ],
        )

    async def board(self, include_archived: bool = False) -> HabitBoard:
        where = [] if include_archived else [HabitRow.archived.is_(False)]
        rows = await self.rows.all(*where, order_by=[HabitRow.sort_order])
        ids = [r.id for r in rows]
        since = self.today - timedelta(days=stats.LOOKBACK)
        logs, frozen = await self._logs(ids, since), await self._frozen(ids, since)
        skipped = await self._skipped(ids, since)
        habits = [self._view(r, logs[r.id], frozen[r.id], skipped[r.id]) for r in rows]
        live = [h for h in habits if not h.archived]
        due = [
            h
            for h in live
            if (rule_of_view(h).scheduled(self.today) or h.frequency == "weekly_count")
            and not h.skipped_today
        ]
        return HabitBoard(
            habits=habits,
            done_today=sum(1 for h in due if h.done_today),
            due_today=len(due),
            freezes_left=await self.freezes_left(),
        )

    async def suggestions(self, tz: ZoneInfo) -> list[ReminderSuggestion]:
        """Habits whose reminder could move to when they're usually done (see `timing`)."""
        since = self.today - timedelta(days=timing.WINDOW_DAYS)
        rows = await self.session.execute(
            select(HabitRow.id, HabitRow.remind_at, HabitLogRow.log_date, HabitLogRow.created_at)
            .join(HabitLogRow, HabitLogRow.habit_id == HabitRow.id)
            .where(
                HabitRow.user_id == self.user_id,
                HabitRow.archived.is_(False),
                HabitLogRow.log_date >= since,
                HabitLogRow.count > 0,
                ~select(RoutineRow.id)
                .where(RoutineRow.id == HabitRow.routine_id, RoutineRow.remind_at.is_not(None))
                .exists(),
            )
        )
        times: dict[UUID, list[datetime]] = defaultdict(list)
        current: dict[UUID, time | None] = {}
        for habit_id, remind_at, day, created in rows:
            current[habit_id] = remind_at
            local = created.astimezone(tz)
            if local.date() == day:
                times[habit_id].append(local)
        out = []
        for habit_id, made in times.items():
            at = timing.suggest([m.time() for m in made], current[habit_id])
            if at is not None:
                out.append(ReminderSuggestion(habit_id=habit_id, at=at, samples=len(made)))
        return out

    async def one(self, habit_id: UUID) -> Habit:
        row = await self.rows.get(habit_id)
        since = self.today - timedelta(days=stats.LOOKBACK)
        return self._view(
            row,
            (await self._logs([row.id], since))[row.id],
            (await self._frozen([row.id], since))[row.id],
            (await self._skipped([row.id], since))[row.id],
        )

    async def history(self, habit_id: UUID) -> HabitHistory:
        row = await self.rows.get(habit_id)
        since = self.today - timedelta(days=stats.HEATMAP_DAYS - 1)
        logs = sorted((await self._logs([row.id], since))[row.id])
        frozen = sorted((await self._frozen([row.id], since))[row.id])
        skipped = sorted(
            d for d in (await self._skipped([row.id], since))[row.id] if d <= self.today
        )
        return HabitHistory(
            days=[DayCount(date=d, count=c) for d, c in logs], frozen=frozen, skipped=skipped
        )

    async def create(self, data: HabitCreate) -> Habit:
        count = await self.session.scalar(
            select(func.count()).where(HabitRow.user_id == self.user_id)
        )
        if (count or 0) >= MAX_HABITS:
            raise invalid(f"You can keep up to {MAX_HABITS} habits; archive or delete some first")
        row = await self.rows.add(**data.model_dump(), start_date=self.today, sort_order=count or 0)
        return await self.one(row.id)

    async def update(self, habit_id: UUID, data: HabitUpdate) -> Habit:
        changes = data.model_dump(exclude_unset=True)
        if "weekdays" in changes and changes["weekdays"] is not None:
            changes["weekdays"] = sorted({d for d in changes["weekdays"] if 1 <= d <= 7})

        def check(row: HabitRow) -> None:
            if row.frequency == "weekdays" and not row.weekdays:
                raise invalid("Pick at least one weekday")

        await self.rows.patch(
            habit_id,
            changes,
            {
                "name",
                "color",
                "frequency",
                "times_per_week",
                "weekdays",
                "target_count",
                "source",
                "archived",
            },
            check,
        )
        return await self.one(habit_id)

    async def delete(self, habit_id: UUID) -> None:
        await self.rows.delete(habit_id)

    async def reorder(self, ids: list[UUID]) -> HabitBoard:
        rows = await self.rows.all(order_by=[HabitRow.sort_order])
        given = {i: n for n, i in enumerate(ids)}
        ordered = sorted(rows, key=lambda r: (given.get(r.id, len(given)), r.sort_order))
        for n, row in enumerate(ordered):
            row.sort_order = n
        await self.session.flush()
        return await self.board()

    async def check_in(self, habit_id: UUID, data: CheckIn) -> Habit:
        row = await self.rows.get(habit_id)
        if data.date > self.today:
            raise invalid("You can't check in for a day that hasn't come yet")
        if data.date < self.today - timedelta(days=stats.LOOKBACK):
            raise invalid("That day is too long ago")
        await set_count(self.session, self.user_id, row.id, data.date, data.count)
        return await self.one(habit_id)

    async def freezes_left(self) -> int:
        first = self.today.replace(day=1)
        used = await self.session.scalar(
            select(func.count()).where(
                HabitFreezeRow.user_id == self.user_id, HabitFreezeRow.day >= first
            )
        )
        return max(FREEZES_PER_MONTH - (used or 0), 0)

    async def freeze(self, habit_id: UUID, day: date) -> Habit:
        """Keep a missed day in the streak; two a month across all habits."""
        row = await self.rows.get(habit_id)
        if not (self.today - timedelta(days=7) <= day < self.today):
            raise invalid("Freezes cover a missed day in the last week")
        if day.month != self.today.month or day.year != self.today.year:
            raise invalid("Freezes come from this month's two")
        if await self.freezes_left() <= 0:
            raise invalid("No streak freezes left this month")
        await self.session.execute(
            insert(HabitFreezeRow)
            .values(user_id=self.user_id, habit_id=row.id, day=day)
            .on_conflict_do_nothing(constraint="habit_freeze_once")
        )
        return await self.one(habit_id)

    async def skip(self, habit_id: UUID, day: date) -> Habit:
        """A day off, today or up to a week ahead: the streak pauses, the reminder stays quiet."""
        row = await self.rows.get(habit_id)
        if row.frequency == "weekly_count":
            raise invalid("A times-a-week habit can be done on any day, so there's nothing to skip")
        if not (self.today <= day <= self.today + timedelta(days=SKIP_AHEAD_DAYS)):
            raise invalid("Skip today or a day in the next week; for a missed day, use a freeze")
        if not rule_of(row).scheduled(day):
            raise invalid("That isn't a day for this habit")
        done = await self.session.scalar(
            select(HabitLogRow.count).where(
                HabitLogRow.user_id == self.user_id,
                HabitLogRow.habit_id == row.id,
                HabitLogRow.log_date == day,
            )
        )
        if (done or 0) >= row.target_count:
            raise invalid("Already done that day")
        await self.session.execute(
            insert(HabitSkipRow)
            .values(user_id=self.user_id, habit_id=row.id, day=day)
            .on_conflict_do_nothing(constraint="habit_skip_once")
        )
        return await self.one(habit_id)

    async def unskip(self, habit_id: UUID, day: date) -> Habit:
        row = await self.rows.get(habit_id)
        await self.session.execute(
            delete(HabitSkipRow).where(
                HabitSkipRow.user_id == self.user_id,
                HabitSkipRow.habit_id == row.id,
                HabitSkipRow.day == day,
            )
        )
        return await self.one(habit_id)

    async def import_csv(self, data: bytes) -> HabitImportResult:
        """Long ("habit,date[,count]") or wide ("Date,Habit A,Habit B" with marks) exports."""
        if len(data) > IMPORT_MAX_BYTES:
            raise invalid("That file is over 2 MB")
        text = data.decode("utf-8-sig", "replace")
        rows = [r for r in csv.reader(io.StringIO(text)) if any(c.strip() for c in r)]
        if len(rows) < 2:
            raise invalid("That file has no rows")
        header = [h.strip().lower() for h in rows[0]]
        marks: list[tuple[str, date, int]] = []
        skipped = 0
        date_col = next((i for i, h in enumerate(header) if h in {"date", "day", "log_date"}), None)
        name_col = next(
            (i for i, h in enumerate(header) if h in {"habit", "name", "habit name", "title"}), None
        )
        if date_col is None:
            raise invalid("The file needs a Date column")
        count_col = next(
            (i for i, h in enumerate(header) if h in {"count", "value", "times"}), None
        )
        for r in rows[1:]:
            day = _parse_day(r[date_col] if date_col < len(r) else "")
            if day is None or day > self.today:
                skipped += 1
                continue
            if name_col is not None:
                name = r[name_col].strip() if name_col < len(r) else ""
                count = (
                    _parse_count(r[count_col])
                    if count_col is not None and count_col < len(r)
                    else 1
                )
                if not name or count <= 0:
                    skipped += 1
                    continue
                marks.append((name[:80], day, count))
            else:
                for i, value in enumerate(r):
                    if i == date_col or i >= len(rows[0]) or not rows[0][i].strip():
                        continue
                    if value.strip().lower() not in FALSY:
                        marks.append((rows[0][i].strip()[:80], day, max(_parse_count(value), 1)))
        if len({m[0] for m in marks}) > MAX_HABITS:
            raise invalid("That file has too many habits")
        existing = {r.name.lower(): r for r in await self.rows.all()}
        created = 0
        for name in dict.fromkeys(m[0] for m in marks):
            if name.lower() not in existing:
                first = min(m[1] for m in marks if m[0] == name)
                existing[name.lower()] = await self.rows.add(
                    name=name, start_date=first, sort_order=len(existing)
                )
                created += 1
        for name, day, count in marks:
            row = existing[name.lower()]
            if day < row.start_date:
                row.start_date = day
            await set_count(
                self.session,
                self.user_id,
                row.id,
                day,
                max(count, row.target_count if count == 1 else count),
            )
        await self.session.flush()
        return HabitImportResult(
            habits_created=created, days_logged=len(marks), skipped_rows=skipped
        )


def rule_of_view(h: Habit) -> stats.Rule:
    return stats.Rule(
        h.frequency, h.target_count, tuple(h.weekdays), h.times_per_week, h.start_date
    )


def _parse_day(value: str) -> date | None:
    value = value.strip()
    if not value:
        return None
    try:
        return dateparser.parse(value, dayfirst=not value[:4].isdigit()).date()
    except (ValueError, OverflowError):
        return None


def _parse_count(value: str) -> int:
    try:
        return int(float(value.strip()))
    except ValueError:
        return 1 if value.strip().lower() not in FALSY else 0


async def set_count(
    session: AsyncSession, user_id: UUID, habit_id: UUID, day: date, count: int
) -> None:
    if count <= 0:
        await session.execute(
            delete(HabitLogRow).where(
                HabitLogRow.user_id == user_id,
                HabitLogRow.habit_id == habit_id,
                HabitLogRow.log_date == day,
            )
        )
        return
    stmt = insert(HabitLogRow).values(user_id=user_id, habit_id=habit_id, log_date=day, count=count)
    await session.execute(
        stmt.on_conflict_do_update(
            constraint="habit_log_once",
            set_={"count": stmt.excluded.count, "updated_at": func.now()},
        )
    )


async def auto_tick(
    session: AsyncSession, user_id: UUID, source: str, day: date, done: bool = True
) -> None:
    """Shloka read, journal written, workout done, pages logged, 3-6-9 complete: tick (or untick)
    those habits."""
    rows = await session.execute(
        select(HabitRow.id, HabitRow.target_count).where(
            HabitRow.user_id == user_id, HabitRow.source == source, HabitRow.archived.is_(False)
        )
    )
    for habit_id, target in rows:
        await set_count(session, user_id, habit_id, day, target if done else 0)


async def open_habits(session: AsyncSession, user_id: UUID, day: date) -> list[HabitRow]:
    """Habits asked for on `day` that aren't done or planned off, in checklist order."""
    rows = await session.execute(
        select(HabitRow, func.coalesce(HabitLogRow.count, 0))
        .outerjoin(
            HabitLogRow, and_(HabitLogRow.habit_id == HabitRow.id, HabitLogRow.log_date == day)
        )
        .where(
            HabitRow.user_id == user_id,
            HabitRow.archived.is_(False),
            ~select(HabitSkipRow.id)
            .where(HabitSkipRow.habit_id == HabitRow.id, HabitSkipRow.day == day)
            .exists(),
        )
        .order_by(HabitRow.routine_order, HabitRow.sort_order)
    )
    return [h for h, count in rows if count < h.target_count and rule_of(h).scheduled(day)]
