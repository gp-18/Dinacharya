"""Events: CRUD, expanding repeats into occurrences, and the gift flag."""

from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.crud import Owned
from app.core.db import get_session
from app.core.errors import invalid
from app.core.recurrence import RecurrenceError, occurrences, validate
from app.events.models import EventRow
from app.events.schemas import Event, EventCreate, EventOccurrence, EventUpdate, GiftMark
from app.profiles.models import ProfileRow

YEARLY_KINDS = {"birthday", "anniversary"}
NOT_NULL = {"title", "kind", "start_date", "remind_offsets", "note"}


def default_offsets(timed: bool) -> list[int]:
    return [30] if timed else [0]


def to_event(row: EventRow) -> Event:
    return Event.model_validate(row, from_attributes=True)


def _span(row: EventRow) -> timedelta:
    return (row.end_date or row.start_date) - row.start_date


def occurrence(row: EventRow, day: date, zone: ZoneInfo | None = None) -> EventOccurrence:
    """One time it happens, moved to the user's `zone` when it's kept in another one."""
    years = day.year - row.start_date.year if row.kind in YEARLY_KINDS else None
    last, time, end_time = day + _span(row), row.time, row.end_time
    if zone and row.tz and time and row.tz != zone.key:
        own = ZoneInfo(row.tz)
        start = datetime.combine(day, time, own).astimezone(zone)
        end = datetime.combine(last, end_time or time, own).astimezone(zone)
        day, time = start.date(), start.time()
        last, end_time = end.date(), end.time() if end_time else None
    return EventOccurrence(
        **to_event(row).model_dump(exclude={"time", "end_time"}),
        date=day,
        time=time,
        until=last if last > day else None,
        end_time=end_time,
        years=years if years else None,
        gift_sorted=row.gift_year == day.year,
    )


def expand(
    rows: list[EventRow],
    lo: date,
    hi: date,
    zone: ZoneInfo | None = None,
    *,
    running: bool = False,
) -> list[EventOccurrence]:
    """What starts between two days; with `running`, also what started earlier and is still on."""
    found = []
    for r in rows:
        edge = timedelta(days=1 if r.tz else 0)  # another zone can move it a day either way
        back = _span(r) if running else timedelta(0)
        for d in occurrences(r.rrule, r.start_date, lo - edge - back, hi + edge):
            if d in r.skip_dates:
                continue
            o = occurrence(r, d, zone)
            last = (o.until or o.date) if running else o.date
            if o.date <= hi and last >= lo:
                found.append(o)
    found.sort(key=lambda o: (o.date, o.time is not None, o.time, o.title))
    return found


class EventService:
    def __init__(self, session: AsyncSession, user_id: UUID) -> None:
        self.rows = Owned(session, user_id, EventRow, "Event")

    async def between(self, lo: date, hi: date, *, running: bool = False) -> list[EventOccurrence]:
        rows = await self.rows.all(EventRow.start_date <= hi + timedelta(days=1))
        zone = await self._zone() if any(r.tz for r in rows) else None
        return expand(rows, lo, hi, zone, running=running)

    async def _zone(self) -> ZoneInfo | None:
        name = await self.rows.session.scalar(
            select(ProfileRow.timezone).where(ProfileRow.user_id == self.rows.user_id)
        )
        return ZoneInfo(name) if name else None

    async def all(self) -> list[Event]:
        return [to_event(r) for r in await self.rows.all(order_by=[EventRow.start_date])]

    async def create(self, data: EventCreate) -> Event:
        values = data.model_dump()
        if values["rrule"] is None and data.kind in YEARLY_KINDS:
            values["rrule"] = "FREQ=YEARLY"
        values["rrule"] = _rule(values["rrule"], data.start_date)
        if values["remind_offsets"] is None:
            values["remind_offsets"] = default_offsets(data.time is not None)
        values["remind_offsets"] = sorted(set(values["remind_offsets"]), reverse=True)
        row = EventRow(user_id=self.rows.user_id, **values)
        _tidy(row)
        self.rows.session.add(row)
        await self.rows.session.flush()
        return to_event(row)

    async def update(self, event_id: UUID, data: EventUpdate) -> Event:
        changes: dict[str, Any] = data.model_dump(exclude_unset=True)
        if changes.get("remind_offsets") is not None:
            changes["remind_offsets"] = sorted(set(changes["remind_offsets"]), reverse=True)

        before = await self.rows.get(event_id)
        moved_to = changes.get("start_date")
        if moved_to and before.end_date and "end_date" not in changes:
            changes["end_date"] = moved_to + _span(before)  # as long as it was
        if "time" in changes and "end_time" not in changes and changes["time"] != before.time:
            changes |= {"end_time": None, "end_date": None}

        def check(row: EventRow) -> None:
            row.rrule = _rule(row.rrule, row.start_date)
            _tidy(row)

        return to_event(await self.rows.patch(event_id, changes, NOT_NULL, check))

    async def delete(self, event_id: UUID) -> None:
        await self.rows.delete(event_id)

    async def mark_gift(self, event_id: UUID, data: GiftMark) -> Event:
        row = await self.rows.get(event_id)
        if row.kind != "birthday":
            raise invalid("Only birthdays have a gift")
        row.gift_year = data.year if data.sorted else None
        await self.rows.session.flush()
        return to_event(row)


def _tidy(row: EventRow) -> None:
    """Make the end fit the start: none for birthdays, the next day when it's overnight."""
    if row.kind in YEARLY_KINDS:
        row.end_date = row.end_time = None
    if row.time is None:
        row.end_time = row.tz = None
    if row.end_date and row.end_date < row.start_date:
        raise invalid("The last day can't be before the first")
    if row.time and row.end_date and row.end_date > row.start_date and not row.end_time:
        raise invalid("Add the time it ends, too")
    if row.end_date == row.start_date:
        row.end_date = None
    if row.time and row.end_time and not row.end_date:
        if row.end_time == row.time:
            row.end_time = None
        elif row.end_time < row.time:
            row.end_date = row.start_date + timedelta(days=1)


def _rule(rule: str | None, start: date) -> str | None:
    try:
        return validate(rule, start)
    except RecurrenceError as exc:
        raise invalid(str(exc)) from exc


def get_event_service(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> EventService:
    return EventService(session, user.id)
