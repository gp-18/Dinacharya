import datetime as dt
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.core.schemas import Amount, LongText, Schema
from app.quick_add.parser import EventKind, Kind

SavesAs = Literal["todo", "event", "habit", "bill", "expense", "note", "inbox"]


class QuickAddText(Schema):
    text: LongText


class QuickAddPreview(Schema):
    kind: Kind
    title: str
    date: dt.date | None
    time: dt.time | None
    amount: Amount | None
    rrule: str | None
    weekdays: list[int]
    day_of_month: int | None
    event_kind: EventKind | None
    method: str | None
    tags: list[str]
    saves_as: SavesAs = Field(
        description="What saving does now. Kinds without a saver yet go to the Inbox."
    )


class QuickAddResult(Schema):
    preview: QuickAddPreview
    saved_as: SavesAs
    id: UUID
