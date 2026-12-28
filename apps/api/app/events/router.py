from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status

import app.events.hooks  # noqa: F401  (calendar, attention, coming, reminders, quick add)
from app.core.errors import invalid
from app.core.rate_limit import WRITE
from app.events.schemas import Event, EventCreate, EventOccurrence, EventUpdate, GiftMark
from app.events.service import EventService, get_event_service
from app.google.deps import push_after_write

router = APIRouter(prefix="/api/events", tags=["events"])

MAX_DAYS = 400
SYNCED = [Depends(push_after_write), *WRITE]  # and on to Google Calendar, when connected


@router.get("", response_model=list[EventOccurrence], operation_id="listEventOccurrences")
async def list_occurrences(
    start: date = Query(),
    end: date = Query(),
    events: EventService = Depends(get_event_service),
) -> list[EventOccurrence]:
    """Each time an event happens between two days, repeats expanded."""
    if end < start or (end - start).days > MAX_DAYS:
        raise invalid(f"end must be on or after start, at most {MAX_DAYS} days later")
    return await events.between(start, end)


@router.get("/all", response_model=list[Event], operation_id="listEvents")
async def list_events(events: EventService = Depends(get_event_service)) -> list[Event]:
    return await events.all()


@router.post(
    "",
    response_model=Event,
    status_code=status.HTTP_201_CREATED,
    operation_id="createEvent",
    dependencies=SYNCED,
)
async def create_event(
    body: EventCreate, events: EventService = Depends(get_event_service)
) -> Event:
    return await events.create(body)


@router.patch("/{event_id}", response_model=Event, operation_id="updateEvent", dependencies=SYNCED)
async def update_event(
    event_id: UUID, body: EventUpdate, events: EventService = Depends(get_event_service)
) -> Event:
    return await events.update(event_id, body)


@router.delete(
    "/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteEvent",
    dependencies=SYNCED,
)
async def delete_event(
    event_id: UUID, events: EventService = Depends(get_event_service)
) -> Response:
    await events.delete(event_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{event_id}/gift", response_model=Event, operation_id="markGift", dependencies=WRITE)
async def mark_gift(
    event_id: UUID, body: GiftMark, events: EventService = Depends(get_event_service)
) -> Event:
    """Birthdays: tick "gift sorted" for one year (it clears itself the next year)."""
    return await events.mark_gift(event_id, body)
