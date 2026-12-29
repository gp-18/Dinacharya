"""Calendar sources (SPEC 3.3): each area that puts things on the calendar registers one.

Events, birthdays, bills, reviews, habits and prep join as their phases are built.
"""

from collections import Counter
from collections.abc import Awaitable, Callable
from datetime import date, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import exists, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.blocks.models import TimeBlockRow
from app.calendar.schemas import CalendarItem
from app.goals.models import GoalRow
from app.goals.periods import days
from app.profiles.models import ProfileRow
from app.todos.models import TodoRow
from app.todos.service import planned_work
from app.trips.models import TripRow

CalendarSource = Callable[[AsyncSession, UUID, date, date], Awaitable[list[CalendarItem]]]

SOURCES: list[CalendarSource] = []


def calendar_source(source: CalendarSource) -> CalendarSource:
    """Decorator: register a function returning the items between two dates."""
    SOURCES.append(source)
    return source


async def collect(
    session: AsyncSession, user_id: UUID, start: date, end: date
) -> list[CalendarItem]:
    items: list[CalendarItem] = []
    for source in SOURCES:
        items.extend(await source(session, user_id, start, end))
    items.sort(key=lambda i: (i.date, i.time is not None, i.time or date.min, i.kind, i.title))
    return items


@calendar_source
async def goals(session: AsyncSession, user_id: UUID, start: date, end: date) -> list[CalendarItem]:
    """Weekly goals as one "Week goals" chip on their Monday; daily goals on their day."""
    rows = await session.scalars(
        select(GoalRow).where(
            GoalRow.user_id == user_id,
            GoalRow.period.in_(["week", "day"]),
            GoalRow.period_start.between(start, end),
            GoalRow.status != "dropped",
        )
    )
    items: list[CalendarItem] = []
    weeks: set[date] = set()
    for r in rows:
        if r.period == "day":
            items.append(
                CalendarItem(
                    kind="goal", ref_id=r.id, title=r.title, date=r.period_start, href="/plans"
                )
            )
        elif r.period_start not in weeks:
            weeks.add(r.period_start)
            week = r.period_start.isocalendar().week
            items.append(
                CalendarItem(
                    kind="goal",
                    ref_id=r.id,
                    title=f"Week {week} goals",
                    date=r.period_start,
                    href="/plans",
                )
            )
    return items


@calendar_source
async def todos(session: AsyncSession, user_id: UUID, start: date, end: date) -> list[CalendarItem]:
    """Own dated to-dos, and goal to-dos with a time that no time block already shows."""
    has_block = exists().where(
        TimeBlockRow.todo_id == TodoRow.id, TimeBlockRow.date == TodoRow.date
    )
    rows = await session.scalars(
        select(TodoRow).where(
            TodoRow.user_id == user_id,
            (TodoRow.source == "own") | (TodoRow.time.is_not(None) & ~has_block),
            TodoRow.date.between(start, end),
            TodoRow.dismissed_at.is_(None),
        )
    )
    return [
        CalendarItem(
            kind="todo",
            ref_id=r.id,
            title=r.title,
            date=r.date,
            time=r.time,
            done=r.done_at is not None,
            movable=True,
        )
        for r in rows
    ]


@calendar_source
async def goal_todos(
    session: AsyncSession, user_id: UUID, start: date, end: date
) -> list[CalendarItem]:
    """The rest of a day's goal work as one chip ("4 from your goals", or its title when there's
    one): its to-dos and, for the days ahead, what the goals will ask for."""
    first: dict[date, tuple[UUID, str]] = {}
    open_: Counter[date] = Counter()
    total: Counter[date] = Counter()
    rows = await session.execute(
        select(TodoRow.id, TodoRow.title, TodoRow.date, TodoRow.done_at)
        .outerjoin(
            TimeBlockRow,
            (TimeBlockRow.todo_id == TodoRow.id) & (TimeBlockRow.date == TodoRow.date),
        )
        .where(
            TodoRow.user_id == user_id,
            TodoRow.source == "goal",
            # Not a day goal's own to-do: the goal has a chip already.
            TodoRow.goal_target_id.is_not(None)
            | TodoRow.goal_step_id.is_not(None)
            | TodoRow.smaller_version_of.is_not(None),
            TodoRow.time.is_(None),
            TodoRow.date.between(start, end),
            TodoRow.dismissed_at.is_(None),
            TimeBlockRow.id.is_(None),
        )
        .order_by(TodoRow.created_at)
    )
    for todo_id, title, day, done_at in rows:
        first.setdefault(day, (todo_id, title))
        total[day] += 1
        open_[day] += done_at is None
    zone = await session.scalar(select(ProfileRow.timezone).where(ProfileRow.user_id == user_id))
    tomorrow = datetime.now(ZoneInfo(zone or "UTC")).date() + timedelta(days=1)
    if end >= tomorrow:
        for work in await planned_work(session, user_id, max(start, tomorrow), end):
            if work.kind == "goal":
                continue  # the day goal has its own chip
            first.setdefault(work.date, (work.id, work.title))
            total[work.date] += 1
            open_[work.date] += 1
    return [
        CalendarItem(
            kind="goal",
            ref_id=first[day][0],
            title=f"{count} from your goals" if count > 1 else first[day][1],
            date=day,
            done=not open_[day],
            href=f"/calendar?view=day&date={day}",
        )
        for day, count in total.items()
    ]


@calendar_source
async def blocks(
    session: AsyncSession, user_id: UUID, start: date, end: date
) -> list[CalendarItem]:
    rows = await session.scalars(
        select(TimeBlockRow).where(
            TimeBlockRow.user_id == user_id, TimeBlockRow.date.between(start, end)
        )
    )
    return [
        CalendarItem(
            kind="block",
            ref_id=r.id,
            title=r.title,
            date=r.date,
            time=r.start_time,
            end_time=r.end_time,
            movable=True,
        )
        for r in rows
    ]


@calendar_source
async def trips(session: AsyncSession, user_id: UUID, start: date, end: date) -> list[CalendarItem]:
    """A trip shows on every day it covers that falls in the range."""
    rows = await session.scalars(
        select(TripRow).where(
            TripRow.user_id == user_id,
            TripRow.start_date.is_not(None),
            TripRow.start_date <= end,
            TripRow.start_date >= start - timedelta(days=366),
        )
    )
    items: list[CalendarItem] = []
    for r in rows:
        first = r.start_date or start  # the query skips undated trips
        last = r.end_date or first
        for d in days(max(first, start), min(last, end)):
            label = "Trip: back home" if d == last and last != first else f"Trip: {r.title}"
            items.append(
                CalendarItem(kind="trip", ref_id=r.id, title=label, date=d, href="/plans#trips")
            )
    return items
