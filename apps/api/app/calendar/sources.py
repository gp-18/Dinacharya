"""Calendar sources (SPEC 3.3): each area that puts things on the calendar registers one.

Events, birthdays, bills, reviews, habits and prep join as their phases are built.
"""

from collections.abc import Awaitable, Callable
from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.blocks.models import TimeBlockRow
from app.calendar.schemas import CalendarItem
from app.goals.models import GoalRow
from app.goals.periods import days
from app.todos.models import TodoRow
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
    """Own dated to-dos. Goal to-dos are left out: their goals are already there."""
    rows = await session.scalars(
        select(TodoRow).where(
            TodoRow.user_id == user_id,
            TodoRow.source == "own",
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
