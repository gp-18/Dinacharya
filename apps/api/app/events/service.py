"""Events: CRUD, expanding repeats into occurrences, and the gift flag."""

from datetime import date
from typing import Any
from uuid import UUID

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.crud import Owned
from app.core.db import get_session
from app.core.errors import invalid
from app.core.recurrence import RecurrenceError, occurrences, validate
from app.events.models import EventRow
from app.events.schemas import Event, EventCreate, EventOccurrence, EventUpdate, GiftMark

YEARLY_KINDS = {"birthday", "anniversary"}
NOT_NULL = {"title", "kind", "start_date", "remind_offsets", "note"}


def default_offsets(timed: bool) -> list[int]:
    return [30] if timed else [0]


def to_event(row: EventRow) -> Event:
    return Event.model_validate(row, from_attributes=True)


def occurrence(row: EventRow, day: date) -> EventOccurrence:
    years = day.year - row.start_date.year if row.kind in YEARLY_KINDS else None
    return EventOccurrence(
        **to_event(row).model_dump(),
        date=day,
        years=years if years else None,
        gift_sorted=row.gift_year == day.year,
    )


def expand(rows: list[EventRow], lo: date, hi: date) -> list[EventOccurrence]:
    found = [occurrence(r, d) for r in rows for d in occurrences(r.rrule, r.start_date, lo, hi)]
    found.sort(key=lambda o: (o.date, o.time is not None, o.time, o.title))
    return found


class EventService:
    def __init__(self, session: AsyncSession, user_id: UUID) -> None:
        self.rows = Owned(session, user_id, EventRow, "Event")

    async def between(self, lo: date, hi: date) -> list[EventOccurrence]:
        return expand(await self.rows.all(EventRow.start_date <= hi), lo, hi)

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
        return to_event(await self.rows.add(**values))

    async def update(self, event_id: UUID, data: EventUpdate) -> Event:
        changes: dict[str, Any] = data.model_dump(exclude_unset=True)
        if changes.get("remind_offsets") is not None:
            changes["remind_offsets"] = sorted(set(changes["remind_offsets"]), reverse=True)

        def check(row: EventRow) -> None:
            row.rrule = _rule(row.rrule, row.start_date)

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
