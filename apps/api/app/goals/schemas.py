import datetime as dt
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import Field, model_validator

from app.core.schemas import Amount, Label, Schema, Title
from app.goals.periods import Period

ProgressMode = Literal["manual", "tasks", "target"]
WorkDays = Annotated[
    list[Annotated[int, Field(ge=0, le=6)]],
    Field(max_length=7, description="Days the daily targets fall on, 0 = Monday"),
]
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
    work_days: WorkDays = Field(default_factory=lambda: [0, 1, 2, 3, 4, 5, 6])
    from_today: bool = Field(
        default=False, description="Share a number out over the days left, not the days gone by"
    )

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
    work_days: WorkDays | None = None


class Progress(Schema):
    done: Amount = Field(description="Logged amount, finished steps or finished to-dos")
    total: Amount | None = Field(description="Target, step count or to-do count; null if manual")
    percent: int = Field(ge=0, le=100)
    # Only on a monthly goal; already part of done and total.
    weeks_done: int = Field(description="Finished weekly goals that feed this goal")
    weeks_total: int = Field(description="Weekly goals that feed it, plus weeks_empty")
    weeks_empty: int = Field(description="Weeks after the first of them that have no goal")
    from_weeks: Amount = Field(description="Amount added by finished weekly goals")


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
    period_start: date = Field(description="The month's 1st, the week's Sunday or the day")
    period_end: date = Field(description="The last day it plans: a month ends on a Saturday")
    parent_id: UUID | None
    progress_mode: ProgressMode
    target_value: Amount | None
    unit: str | None
    manual_progress: int
    status: GoalStatus
    color: str | None
    work_days: list[int]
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


class TargetEdit(Schema):
    level: Literal["week", "day"]
    date: dt.date = Field(description="The day, or the week's first day")
    value: Amount = Field(ge=0)


class WeekAmount(Schema):
    date: dt.date = Field(description="Any day in the week")
    value: Amount = Field(ge=0)


class DayCell(Schema):
    date: dt.date
    target: Amount | None = Field(description="Null on a day off")
    done: Amount
    status: Literal["hit", "partly", "missed", "today", "coming", "off"]


class WeekCard(Schema):
    start: dt.date
    end: dt.date
    target: Amount
    done: Amount
    status: Literal["hit", "missed", "in_progress", "coming"]
    days: list[DayCell]


class ChartPoint(Schema):
    date: dt.date
    planned: Amount = Field(description="Cumulative planned")
    actual: Amount | None = Field(description="Cumulative done; null after today")


class Breakdown(Schema):
    goal_id: UUID
    title: str
    unit: str | None
    period_start: dt.date
    period_end: dt.date
    target: Amount
    done: Amount
    expected: Amount = Field(description="What the plan says should be done by today")
    work_days: list[int]
    weeks: list[WeekCard]
    chart: list[ChartPoint]


class MonthDay(Schema):
    """How much goal work a day has. Days gone by offer nothing."""

    date: dt.date
    offered: int = Field(description="Goal work not picked yet")
    picked: int = Field(description="To-dos that belong to a goal, done or not")
    done: int


class MonthAmount(Schema):
    """What a monthly number goal asks of one week."""

    goal_id: UUID
    target: Amount
    done: Amount


class MonthWeek(Schema):
    start: dt.date
    end: dt.date
    amounts: list[MonthAmount]
    days: list[MonthDay]


class MonthPlan(Schema):
    """The goals tree (SPEC 3.4): a month, its 4 or 5 weeks and their days."""

    month: dt.date = Field(description="The 1st of the month")
    start: dt.date = Field(description="The first week's Sunday")
    end: dt.date = Field(description="The last week's Saturday")
    goals: list[Goal] = Field(description="Every goal in those weeks, month before week before day")
    weeks: list[MonthWeek]


class CarryRequest(Schema):
    period: Period
    period_start: dt.date = Field(description="Any day in the period to carry from")
