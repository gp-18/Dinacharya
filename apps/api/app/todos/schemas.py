import datetime as dt
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, StringConstraints

from app.core.schemas import Amount, Schema, Title
from app.goals.periods import Period

Tag = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
Minutes = Annotated[int, Field(ge=1, le=1440)]
Priority = Annotated[int, Field(ge=0, le=3, description="0 none, 1 low, 2 medium, 3 high")]
Pomodoros = Annotated[int, Field(ge=0, le=20)]
Notes = Annotated[str, Field(max_length=5000)]


class GoalRef(Schema):
    id: UUID
    title: str
    period: Period
    period_start: dt.date


class Share(Schema):
    """Today's share of a target goal, e.g. 2 problems."""

    value: Amount
    unit: str | None


class Todo(Schema):
    id: UUID
    title: str
    notes: str
    date: dt.date
    time: dt.time | None
    source: Literal["goal", "own"]
    goal_id: UUID | None
    work_id: UUID | None = Field(description="The target, step or missed to-do it was picked from")
    est_minutes: int | None
    actual_minutes: int
    priority: int
    tags: list[str]
    pinned: bool
    pomodoros_planned: int
    done: bool
    moved_from_date: dt.date | None
    times_moved: int = Field(default=0, description="How often it was put off to a later day")
    dont_miss_twice: bool = Field(description="A smaller version of yesterday's missed goal to-do")
    share: Share | None
    chain: list[GoalRef] = Field(description="The goal it comes from, then its parents")


PlannedKind = Literal["target", "step", "goal", "missed"]


class PlannedTodo(Schema):
    """Goal work offered for a day. It becomes a to-do when it's picked, with
    POST /api/todos/planned."""

    kind: PlannedKind
    id: UUID = Field(description="The day target's, step's, day goal's or missed to-do's id")
    title: str
    share: Share | None
    chain: list[GoalRef]
    dont_miss_twice: bool = Field(description="A smaller version of yesterday's missed share")


class PlannedCreate(Schema):
    kind: PlannedKind
    id: UUID
    time: dt.time | None = None
    date: dt.date | None = Field(default=None, description="Steps only: do it on this day")


class TodoDay(Schema):
    date: dt.date
    items: list[Todo]
    planned: list[PlannedTodo] = Field(
        description="What goals offer that day and isn't picked; none on past days"
    )


class TodoCreate(Schema):
    title: Title
    date: dt.date | None = Field(default=None, description="Defaults to today")
    time: dt.time | None = None
    notes: Notes = ""
    est_minutes: Minutes | None = None
    priority: Priority = 0
    tags: list[Tag] = Field(default_factory=list, max_length=10)
    pinned: bool = False
    pomodoros_planned: Pomodoros = 0
    goal_id: UUID | None = None


class TodoUpdate(Schema):
    """Only the fields sent are changed."""

    title: Title | None = None
    date: dt.date | None = None
    time: dt.time | None = None
    notes: Notes | None = None
    est_minutes: Minutes | None = None
    priority: Priority | None = None
    tags: list[Tag] | None = Field(default=None, max_length=10)
    pinned: bool | None = None
    pomodoros_planned: Pomodoros | None = None
    goal_id: UUID | None = None
    done: bool | None = None
