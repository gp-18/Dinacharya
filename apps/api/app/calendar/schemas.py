import datetime as dt
from typing import Literal
from uuid import UUID

from app.core.schemas import Schema

ItemKind = Literal[
    "goal",
    "todo",
    "block",
    "trip",
    "event",
    "birthday",
    "anniversary",
    "bill",
    "review",
    "habit",
    "prep",
    "plant",
]


class CalendarItem(Schema):
    kind: ItemKind
    ref_id: UUID
    title: str
    date: dt.date
    time: dt.time | None = None
    end_time: dt.time | None = None
    done: bool = False
    movable: bool = False
    href: str | None = None
