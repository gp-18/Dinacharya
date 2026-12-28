import datetime as dt
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field

from app.core.schemas import Schema, Title

EventKind = Literal["event", "birthday", "anniversary", "reminder"]
# Minutes before the event (timed) or before 9 am on the day (all-day); max 30 days.
Offsets = Annotated[list[Annotated[int, Field(ge=0, le=43200)]], Field(max_length=5)]


class EventCreate(Schema):
    title: Title
    kind: EventKind = "event"
    start_date: dt.date
    time: dt.time | None = None
    end_date: dt.date | None = Field(
        default=None, description="The last day, when it runs over more than one"
    )
    end_time: dt.time | None = Field(
        default=None, description="Timed events; earlier than the start means the next day"
    )
    rrule: str | None = Field(
        default=None, description="RRULE body, e.g. FREQ=YEARLY. Birthdays default to yearly."
    )
    remind_offsets: Offsets | None = Field(
        default=None, description="Defaults: all-day on the day at 9 am, timed 30 minutes before"
    )
    note: str = Field(default="", max_length=1000)


class EventUpdate(Schema):
    title: Title | None = None
    kind: EventKind | None = None
    start_date: dt.date | None = None
    time: dt.time | None = None
    end_date: dt.date | None = Field(
        default=None, description="The last day, when it runs over more than one"
    )
    end_time: dt.time | None = Field(
        default=None, description="Timed events; earlier than the start means the next day"
    )
    rrule: str | None = None
    remind_offsets: Offsets | None = None
    note: str | None = Field(default=None, max_length=1000)


class Event(Schema):
    id: UUID
    title: str
    kind: EventKind
    start_date: dt.date
    time: dt.time | None
    end_date: dt.date | None
    end_time: dt.time | None
    tz: str | None = Field(description="The zone of these times; null: the user's own")
    rrule: str | None
    remind_offsets: list[int]
    note: str


class EventOccurrence(Event):
    """One time it happens; `date`, `time`, `until` and `end_time` are in the user's zone."""

    date: dt.date
    until: dt.date | None = Field(description="The last day, when it isn't `date`")
    years: int | None = Field(description="Age or years married on this date, when known")
    gift_sorted: bool = Field(description="Birthdays: a gift is sorted for this year")


class GiftMark(Schema):
    year: int = Field(ge=1900, le=3000)
    sorted: bool
