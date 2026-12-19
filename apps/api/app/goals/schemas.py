import datetime as dt
from datetime import date
from decimal import Decimal
from typing import Literal, Self
from uuid import UUID

from pydantic import Field, model_validator

from app.core.schemas import Amount, Label, Schema, Title
from app.goals.periods import Period

ProgressMode = Literal["manual", "tasks", "target"]
GoalStatus = Literal["active", "done", "dropped"]


class GoalCreate(Schema):
    title: Title
    period: Period
    period_start: date = Field(description="Any day in the period; stored as its first day")
    parent_id: UUID | None = None
    progress_mode: ProgressMode = "manual"
    target_value: Amount | None = Field(default=None, gt=0)
    unit: Label | None = None
    color: Label | None = None

    @model_validator(mode="after")
    def _target_needs_value(self) -> Self:
        if self.progress_mode == "target" and self.target_value is None:
            raise ValueError("A target goal needs a target value")
        return self


class GoalUpdate(Schema):
    """Only the fields sent are changed."""

    title: Title | None = None
    period: Period | None = None
    period_start: date | None = None
    parent_id: UUID | None = None
    progress_mode: ProgressMode | None = None
    target_value: Amount | None = Field(default=None, gt=0)
    unit: Label | None = None
    color: Label | None = None
    status: GoalStatus | None = None
    manual_progress: int | None = Field(default=None, ge=0, le=100)


class Progress(Schema):
    done: Amount = Field(description="Logged amount, finished steps or finished to-dos")
    total: Amount | None = Field(description="Target, step count or to-do count; null if manual")
    percent: int = Field(ge=0, le=100)


class Step(Schema):
    id: UUID
    title: str
    planned_date: date | None
    done: bool


class StepCreate(Schema):
    title: Title
    planned_date: date | None = None


class StepUpdate(Schema):
    title: Title | None = None
    planned_date: date | None = None
    done: bool | None = None


class Goal(Schema):
    id: UUID
    title: str
    period: Period
    period_start: date
    period_end: date
    parent_id: UUID | None
    progress_mode: ProgressMode
    target_value: Amount | None
    unit: str | None
    manual_progress: int
    status: GoalStatus
    color: str | None
    progress: Progress
    steps: list[Step]


class LogCreate(Schema):
    value: Amount = Field(description="Amount done; negative to correct an earlier log")
    date: dt.date | None = Field(default=None, description="Defaults to today")

    @model_validator(mode="after")
    def _not_zero(self) -> Self:
        if self.value == Decimal(0):
            raise ValueError("value must not be zero")
        return self
