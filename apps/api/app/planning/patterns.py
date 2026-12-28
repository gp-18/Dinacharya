"""Patterns on Progress: how your days differ when you sleep enough, work out or focus.

Compares averages on days with and without something over the last 8 weeks (today left
out, it isn't over). Only differences big enough to notice, with 5+ days on each side,
are shown. It's a comparison, not a cause: the card says so."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from statistics import mean
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.journal.models import JournalEntryRow
from app.planning.schemas import Pattern, PatternMeasure, Patterns
from app.pomodoro.models import PomodoroSessionRow
from app.profiles.schemas import Profile
from app.todos.models import TodoRow
from app.wellbeing.models import DailyLogRow, WorkoutRow

WINDOW_DAYS = 56
MIN_DAYS = 5
FOCUS_DAY = 60  # minutes that make a "focused day"
# The smallest difference worth showing, per measure: (absolute, relative).
NOTICE: dict[PatternMeasure, tuple[float, float]] = {
    "mood": (0.3, 0.0),
    "focus": (15, 0.15),
    "todos": (1, 0.2),
}


@dataclass(frozen=True)
class Comparison:
    with_value: float
    without_value: float
    days_with: int
    days_without: int


def compare(days: list[tuple[bool, float]], measure: PatternMeasure) -> Comparison | None:
    """Average of `measure` on days with vs without; None when too few days or too small."""
    yes = [v for flag, v in days if flag]
    no = [v for flag, v in days if not flag]
    if len(yes) < MIN_DAYS or len(no) < MIN_DAYS:
        return None
    a, b = mean(yes), mean(no)
    absolute, relative = NOTICE[measure]
    if abs(a - b) < absolute or (relative and abs(a - b) < relative * max(a, b)):
        return None
    digits = 1 if measure == "mood" else 0
    return Comparison(round(a, digits), round(b, digits), len(yes), len(no))


async def patterns(session: AsyncSession, user_id: UUID, today: date, profile: Profile) -> Patterns:
    tz = ZoneInfo(profile.timezone)
    start, end = today - timedelta(days=WINDOW_DAYS), today - timedelta(days=1)
    days = [start + timedelta(days=i) for i in range(WINDOW_DAYS)]
    sleep_goal = profile.targets.sleep_hours

    mood: dict[date, float] = {
        d: float(m or 0)
        for d, m in await session.execute(
            select(JournalEntryRow.entry_date, JournalEntryRow.mood).where(
                JournalEntryRow.user_id == user_id,
                JournalEntryRow.entry_date.between(start, end),
                JournalEntryRow.mood.is_not(None),
            )
        )
    }
    slept: dict[date, bool] = {
        d: float(h or 0) >= sleep_goal
        for d, h in await session.execute(
            select(DailyLogRow.log_date, DailyLogRow.sleep_hours).where(
                DailyLogRow.user_id == user_id,
                DailyLogRow.log_date.between(start, end),
                DailyLogRow.sleep_hours.is_not(None),
            )
        )
    }
    worked_out = set(
        await session.scalars(
            select(WorkoutRow.workout_date).where(
                WorkoutRow.user_id == user_id,
                WorkoutRow.workout_date.between(start, end),
                WorkoutRow.done_at.is_not(None),
            )
        )
    )
    focus: dict[date, float] = defaultdict(float)
    for s in await session.scalars(
        select(PomodoroSessionRow).where(
            PomodoroSessionRow.user_id == user_id,
            PomodoroSessionRow.kind == "focus",
            PomodoroSessionRow.started_at >= datetime.combine(start, time(), tz),
            PomodoroSessionRow.started_at < datetime.combine(today, time(), tz),
        )
    ):
        focus[s.started_at.astimezone(tz).date()] += s.minutes
    todos: dict[date, tuple[int, int]] = {
        d: (planned, done)
        for d, planned, done in await session.execute(
            select(
                TodoRow.date,
                func.count(),
                func.count().filter(TodoRow.done_at.is_not(None)),
            )
            .where(TodoRow.user_id == user_id, TodoRow.date.between(start, end))
            .group_by(TodoRow.date)
        )
    }

    planned_days = [d for d in days if todos.get(d, (0, 0))[0] > 0]
    sleep_label = f"slept {sleep_goal:g} h or more"
    checks: list[tuple[str, str, PatternMeasure, list[tuple[bool, float]]]] = [
        (
            "sleep_mood",
            sleep_label,
            "mood",
            [(slept[d], mood[d]) for d in days if d in slept and d in mood],
        ),
        ("sleep_focus", sleep_label, "focus", [(slept[d], focus[d]) for d in days if d in slept]),
        ("workout_mood", "worked out", "mood", [(d in worked_out, mood[d]) for d in mood]),
        (
            "focus_todos",
            f"focused {FOCUS_DAY} minutes or more",
            "todos",
            [(focus[d] >= FOCUS_DAY, float(todos[d][1])) for d in planned_days],
        ),
    ]
    items = []
    for key, condition, measure, pairs in checks:
        c = compare(pairs, measure)
        if c is not None:
            items.append(
                Pattern(
                    key=key,
                    condition=condition,
                    measure=measure,
                    with_value=c.with_value,
                    without_value=c.without_value,
                    days_with=c.days_with,
                    days_without=c.days_without,
                )
            )
    logged = len(set(mood) | set(slept) | set(focus) | set(planned_days))
    return Patterns(items=items, days_logged=logged, window_days=WINDOW_DAYS)
