import datetime as dt
from typing import Literal, Self
from uuid import UUID

from pydantic import ConfigDict, model_validator

from app.core.schemas import Schema, Title

Kind = Literal["focus", "family", "errands", "health", "reading", "other"]


def _check_order(start: dt.time | None, end: dt.time | None) -> None:
    if start is not None and end is not None and end <= start:
        raise ValueError("A block must end after it starts")


class TimeBlock(Schema):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    date: dt.date
    start_time: dt.time
    end_time: dt.time
    title: str
    kind: Kind
    todo_id: UUID | None


class TimeBlockCreate(Schema):
    date: dt.date | None = None
    start_time: dt.time
    end_time: dt.time
    title: Title
    kind: Kind = "focus"
    todo_id: UUID | None = None

    @model_validator(mode="after")
    def _order(self) -> Self:
        _check_order(self.start_time, self.end_time)
        return self


class TimeBlockUpdate(Schema):
    date: dt.date | None = None
    start_time: dt.time | None = None
    end_time: dt.time | None = None
    title: Title | None = None
    kind: Kind | None = None
    todo_id: UUID | None = None

    @model_validator(mode="after")
    def _order(self) -> Self:
        _check_order(self.start_time, self.end_time)
        return self
