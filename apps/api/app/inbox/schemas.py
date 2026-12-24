import datetime as dt
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.core.schemas import LongText, Schema

InboxSource = Literal["typed", "quick_add", "telegram", "focus_note", "shared"]
SortedTo = Literal["today", "day", "note", "expense", "deleted"]


class InboxItem(Schema):
    id: UUID
    text: str
    source: InboxSource
    captured_at: datetime


class InboxItemCreate(Schema):
    text: LongText
    source: Literal["typed", "focus_note", "shared"] = "typed"


class InboxSort(Schema):
    to: SortedTo
    date: dt.date | None = Field(default=None, description='For "day": the day to do it')


class InboxSorted(Schema):
    to: SortedTo
    id: UUID | None = Field(description="The to-do, page or money entry it became")
