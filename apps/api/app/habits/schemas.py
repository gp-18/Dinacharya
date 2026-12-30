import datetime as dt
from typing import Literal, Self
from uuid import UUID

from pydantic import Field, model_validator

from app.core.schemas import Schema

Frequency = Literal["daily", "weekdays", "weekly_count"]
Source = Literal["manual", "reading", "shloka", "workout", "journal", "manifest"]
Color = Literal["violet", "sky", "green", "amber", "coral", "blue"]
Weekday = Field(ge=1, le=7)


class HabitFields(Schema):
    name: str = Field(min_length=1, max_length=80)
    color: Color = "violet"
    frequency: Frequency = "daily"
    times_per_week: int = Field(default=3, ge=1, le=7)
    weekdays: list[int] = Field(
        default_factory=list, max_length=7, description="ISO weekdays, 1 = Monday"
    )
    target_count: int = Field(default=1, ge=1, le=100, description="e.g. 8 glasses")
    unit: str | None = Field(default=None, max_length=20)
    remind_at: dt.time | None = None
    source: Source = Field(
        default="manual", description="Auto-habits tick themselves from that area"
    )

    @model_validator(mode="after")
    def _weekdays(self) -> Self:
        self.weekdays = sorted({d for d in self.weekdays if 1 <= d <= 7})
        if self.frequency == "weekdays" and not self.weekdays:
            raise ValueError("Pick at least one weekday")
        return self


class HabitCreate(HabitFields):
    start_date: dt.date | None = Field(
        default=None, description="The first day it is asked for; today when left out"
    )


class HabitUpdate(Schema):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    color: Color | None = None
    frequency: Frequency | None = None
    times_per_week: int | None = Field(default=None, ge=1, le=7)
    weekdays: list[int] | None = Field(default=None, max_length=7)
    target_count: int | None = Field(default=None, ge=1, le=100)
    unit: str | None = Field(default=None, max_length=20)
    remind_at: dt.time | None = None
    source: Source | None = None
    start_date: dt.date | None = None
    archived: bool | None = None


class DayCount(Schema):
    date: dt.date
    count: int


class Habit(HabitFields):
    id: UUID
    archived: bool
    sort_order: int
    routine_id: UUID | None
    start_date: dt.date
    streak: int
    best_streak: int
    streak_unit: Literal["d", "w"]
    percent: int | None = Field(description="Check-ins made over the last 12 weeks")
    today_count: int
    done_today: bool
    missed_yesterday: bool = Field(description="Don't miss twice")
    frozen_yesterday: bool
    skipped_today: bool = Field(description="Planned off today: not due, streak paused")
    skips: list[dt.date] = Field(description="Planned days off from today on")
    week: list[DayCount] = Field(description="This week's counts, Sunday first")


class HabitHistory(Schema):
    days: list[DayCount] = Field(description="The last 12 weeks, oldest first (logged days only)")
    frozen: list[dt.date]
    skipped: list[dt.date]


class ReminderSuggestion(Schema):
    habit_id: UUID
    at: dt.time = Field(description="The usual check-in time over the last four weeks")
    samples: int


class HabitBoard(Schema):
    habits: list[Habit]
    done_today: int
    due_today: int
    freezes_left: int = Field(description="Of the two a month")


class CheckIn(Schema):
    date: dt.date
    count: int = Field(ge=0, le=100, description="0 removes the check-in")


class FreezeDay(Schema):
    date: dt.date


class SkipDay(Schema):
    date: dt.date


class HabitOrder(Schema):
    ids: list[UUID] = Field(max_length=200)


class HabitImportResult(Schema):
    habits_created: int
    days_logged: int
    skipped_rows: int
