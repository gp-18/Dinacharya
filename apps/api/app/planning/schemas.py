import datetime as dt
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.core.schemas import Amount, Schema
from app.todos.schemas import Todo

CandidateKind = Literal["goal", "own", "inbox"]


class Candidate(Schema):
    key: str = Field(description='"todo:<id>", "inbox:<id>" or "planned:<kind>:<id>"')
    kind: CandidateKind
    title: str
    meta: str
    minutes: int = Field(
        description="The estimate, scaled for areas you usually under- or overestimate"
    )
    area: str | None = Field(
        default=None, description="The goal tree (or 'Your own') it's scaled by; None for Inbox"
    )
    scale: float = Field(
        default=1.0, description="How the estimate was scaled: actual / estimate over 4 weeks"
    )
    hard: bool = Field(description="Goal work: placed in your best focus hours when that's on")
    dont_miss_twice: bool
    starred: bool
    picked: bool = Field(description="Already in the day's to-dos")
    fixed_time: dt.time | None = Field(description="Already has a time, so it isn't moved")


class DayPlanDraft(Schema):
    date: dt.date
    candidates: list[Candidate]
    free_minutes: int = Field(description="Free time left today from the calendar and time blocks")
    capacity_minutes: int = Field(description="free_minutes x focus_capacity_ratio")
    habits_minutes: int = Field(description="10 minutes for each habit still due")
    ratio: float
    best_start_hour: int | None
    best_hours_on: bool
    planned_at: dt.datetime | None


class DayPlanSave(Schema):
    top_three: list[str] = Field(default_factory=list, max_length=3)
    keep: list[str] = Field(default_factory=list, max_length=200, description="Keys kept today")
    place: bool = Field(default=True, description="Put the kept items into free time")


class PlacedBlock(Schema):
    todo_id: UUID
    title: str
    start_time: dt.time
    end_time: dt.time
    hard: bool


class DayPlanResult(Schema):
    placed: list[PlacedBlock]
    unplaced: list[str] = Field(description="Titles that didn't fit in today's free time")
    moved: int = Field(description="Items moved to tomorrow")


class EstimateArea(Schema):
    area: str
    estimate: int
    actual: int
    diff_percent: int
    samples: int
    scale: float = Field(description="Future estimates here are multiplied by this")


class HourBar(Schema):
    hour: int
    minutes: int


class Insights(Schema):
    estimates: list[EstimateArea]
    accuracy: int | None = Field(description="Last 4 weeks, 0-100")
    accuracy_before: int | None = Field(description="The 4 weeks before that")
    hours: list[HourBar] = Field(description="Completed focus minutes by start hour, last 4 weeks")
    best_start_hour: int | None
    best_hours_on: bool


class FirstBlock(Schema):
    title: str
    time: dt.time


class CloseDay(Schema):
    date: dt.date
    unfinished: list[Todo]
    inbox_count: int
    journal_written: bool
    tomorrow_first: FirstBlock | None


class CloseDaySave(Schema):
    move: list[UUID] = Field(max_length=200, description="Unfinished to-dos to move to tomorrow")


class CloseDayResult(Schema):
    moved: int


class WeekHabit(Schema):
    name: str
    done: int = Field(description="Days (or check-ins) kept in the reviewed week")
    planned: int
    streak: int
    streak_unit: Literal["d", "w"]


class OpenTodo(Schema):
    id: UUID
    title: str
    date: dt.date
    times_moved: int


class WeekReview(Schema):
    start: dt.date
    end: dt.date
    achievement: int | None
    focus_done_minutes: int
    focus_planned_minutes: int
    mood: float | None
    mood_word: str | None
    accuracy: int | None
    wins: list[str]
    misses: list[str]
    last_lesson: str
    todos_done: int
    todos_total: int
    focus_before_minutes: int = Field(description="Focus in the week before this one")
    mood_before: float | None
    habits: list[WeekHabit]
    open_todos: list[OpenTodo] = Field(
        description="Own to-dos not done from this week or the 3 before it, most put off first"
    )


class WeekTarget(Schema):
    goal_id: UUID
    title: str
    unit: str | None
    goal_week_start: dt.date = Field(
        description="The goal's own week (1-7, 8-14, ...) this plan sets"
    )
    goal_week_end: dt.date
    remaining: Amount
    weeks_left: int
    suggested: Amount
    current: Amount | None


class WeekPlanDraft(Schema):
    week_start: dt.date
    week_end: dt.date
    review: WeekReview
    targets: list[WeekTarget]
    days_off: list[int]
    lesson: str
    locked_at: dt.datetime | None


class WeekCarry(Schema):
    ids: list[UUID] = Field(min_length=1, max_length=100)
    days_off: list[int] = Field(
        default_factory=list, max_length=7, description="ISO weekdays to leave empty"
    )


class WeekCarryResult(Schema):
    moved: int
    days: int = Field(description="Over how many days they were spread")


class TargetSet(Schema):
    goal_id: UUID
    value: Decimal = Field(ge=0, le=1_000_000)


class WeekPlanSave(Schema):
    lesson: str = Field(default="", max_length=2000)
    days_off: list[int] = Field(default_factory=list, max_length=7)
    targets: list[TargetSet] = Field(default_factory=list, max_length=50)


PatternMeasure = Literal["mood", "focus", "todos"]


class Pattern(Schema):
    key: str
    condition: str = Field(description='What the days had, e.g. "slept 7.5 h or more"')
    measure: PatternMeasure = Field(description="mood 1-5, focus minutes or to-dos done")
    with_value: float
    without_value: float
    days_with: int
    days_without: int


class Patterns(Schema):
    items: list[Pattern] = Field(description="Differences big enough to notice, 5+ days each side")
    days_logged: int = Field(description="Days with anything to compare in the window")
    window_days: int
