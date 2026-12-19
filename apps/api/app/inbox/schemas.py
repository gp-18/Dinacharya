from datetime import datetime
from typing import Literal
from uuid import UUID

from app.core.schemas import LongText, Schema

InboxSource = Literal["typed", "quick_add", "telegram", "focus_note"]


class InboxItem(Schema):
    id: UUID
    text: str
    source: InboxSource
    captured_at: datetime


class InboxItemCreate(Schema):
    text: LongText
