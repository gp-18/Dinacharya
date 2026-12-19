import datetime as dt
from typing import Literal, Self
from uuid import UUID

from pydantic import ConfigDict, Field, model_validator

from app.core.schemas import Schema, Title

Kind = Literal["focus", "short", "long"]
Sound = Literal["rain", "cafe", "lofi"]
MAX_SESSION = dt.timedelta(hours=4)


class SessionStep(Schema):
    text: Title
    done: bool = False


class SessionCreate(Schema):
    todo_id: UUID | None = None
    goal_id: UUID | None = None
    kind: Kind = "focus"
    started_at: dt.datetime
    ended_at: dt.datetime
    planned_min: int = Field(ge=1, le=240)
    completed: bool = True
    steps: list[SessionStep] = Field(default_factory=list, max_length=50)
    sound: Sound | None = None

    @model_validator(mode="after")
    def _sane(self) -> Self:
        if self.started_at.tzinfo is None or self.ended_at.tzinfo is None:
            raise ValueError("Times need a timezone offset")
        if not dt.timedelta(0) < self.ended_at - self.started_at <= MAX_SESSION:
            raise ValueError("A session ends after it starts and lasts at most 4 hours")
        return self


class Session(Schema):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    todo_id: UUID | None
    goal_id: UUID | None
    kind: Kind
    started_at: dt.datetime
    ended_at: dt.datetime
    planned_min: int
    completed: bool
    minutes: int
    steps: list[SessionStep]
    sound: Sound | None
