import datetime as dt
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.core.schemas import Schema

Meal = Literal["breakfast", "lunch", "dinner"]


class HealthLogWrite(Schema):
    water: int | None = Field(default=None, ge=0, le=40)
    steps: int | None = Field(default=None, ge=0, le=200_000)
    sleep_hours: Decimal | None = Field(default=None, ge=0, le=24, decimal_places=1)
    energy: Literal[1, 2, 3, 4, 5] | None = None


class Exercise(Schema):
    name: str = Field(min_length=1, max_length=80)
    detail: str = Field(default="", max_length=40, description='e.g. "3 x 12"')
    done: bool = False


class WorkoutWrite(Schema):
    title: str = Field(default="Workout", min_length=1, max_length=80)
    exercises: list[Exercise] = Field(max_length=40)


class Workout(WorkoutWrite):
    done: bool


class SelfCareItem(Schema):
    id: UUID
    name: str
    done: bool


class SelfCareCreate(Schema):
    name: str = Field(min_length=1, max_length=80)


class SelfCareUpdate(Schema):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    archived: bool | None = None


class Done(Schema):
    done: bool


class SleepNight(Schema):
    date: dt.date
    hours: float | None


class HealthTargets(Schema):
    water: int
    steps: int
    sleep_hours: float
    bedtime: dt.time


class HealthDay(Schema):
    date: dt.date
    water: int
    steps: int
    sleep_hours: float | None
    energy: int | None
    targets: HealthTargets
    workout: Workout | None
    last_exercises: list[Exercise] = Field(
        description="The last workout's exercises, to start from"
    )
    self_care: list[SelfCareItem]
    sleep_week: list[SleepNight] = Field(description="The 7 nights up to this day")


class MealSlot(Schema):
    day: int = Field(ge=1, le=7, description="ISO weekday")
    meal: Meal
    dish: str = Field(max_length=120, description="Empty clears the slot")
    ingredients: list[str] = Field(default_factory=list, max_length=30)


class MealWrite(MealSlot):
    week_start: dt.date


class Grocery(Schema):
    name: str
    meals: int = Field(description="How many planned meals need it")


class MealWeek(Schema):
    week_start: dt.date
    meals: list[MealSlot]
    groceries: list[Grocery]
