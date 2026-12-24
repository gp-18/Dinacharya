import datetime as dt
from typing import Literal, Self
from uuid import UUID

from pydantic import ConfigDict, Field, field_validator, model_validator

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
    focused_min: int | None = Field(
        default=None,
        ge=0,
        le=240,
        description="Minutes actually focused, pauses excluded. Omitted: end minus start.",
    )
    completed: bool = True
    steps: list[SessionStep] = Field(default_factory=list, max_length=50)
    sound: Sound | None = None

    @model_validator(mode="after")
    def _sane(self) -> Self:
        if self.started_at.tzinfo is None or self.ended_at.tzinfo is None:
            raise ValueError("Times need a timezone offset")
        if not dt.timedelta(0) < self.ended_at - self.started_at <= MAX_SESSION:
            raise ValueError("A session ends after it starts and lasts at most 4 hours")
        wall = (self.ended_at - self.started_at).total_seconds() / 60
        if self.focused_min is not None and self.focused_min > wall + 1:
            raise ValueError("Focused minutes can't be more than the time between start and end")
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


class AlarmSet(Schema):
    """The running session's end, and what the push should say then."""

    fire_at: dt.datetime = Field(description="When the session or break ends (with a time zone)")
    title: str = Field(min_length=1, max_length=120)
    body: str = Field(default="", max_length=300)
    kind: Literal["focus", "break"] = Field(
        default="focus", description="A focus session holds reminders until it ends; breaks don't"
    )

    @field_validator("fire_at")
    @classmethod
    def _aware(cls, value: dt.datetime) -> dt.datetime:
        if value.tzinfo is None:
            raise ValueError("fire_at needs a time zone")
        return value
