import datetime as dt
from typing import Literal

from pydantic import Field

from app.core.schemas import Amount, Schema

Period = Literal["day", "week", "month"]
CommitmentStatus = Literal["done", "on_track", "behind", "not_yet"]


class Bar(Schema):
    label: str = Field(description='"Mon", "9 am" or "6-12" (the days of a week in the month)')
    start: dt.date
    planned_minutes: int
    achieved_minutes: int
    percent: int | None = Field(description="Achieved / planned; null with nothing planned")
    future: bool = Field(description="Not happened yet: show planned only")


class AreaRow(Schema):
    key: str
    label: str
    unit: str | None = Field(description='"min" for times, "₹" for money, else a count unit')
    done: Amount
    planned: Amount
    percent: int | None
    lower_is_better: bool = Field(default=False, description="Spending: under plan is good")


class Commitment(Schema):
    title: str
    level: Literal["top3", "day", "week", "month"]
    status: CommitmentStatus
    meta: str
    href: str | None = None


class Stat(Schema):
    key: str
    label: str
    value: str
    meta: str


class ProgressReport(Schema):
    period: Period
    start: dt.date
    end: dt.date
    achievement: int | None = Field(
        description="Average of done/planned over the areas (capped at 100% each)"
    )
    focus_done_minutes: int
    focus_planned_minutes: int
    todos_done: int
    todos_total: int
    stats: list[Stat] = Field(description="Extra summary tiles from other areas (prep, mood)")
    bars: list[Bar]
    areas: list[AreaRow]
    commitments: list[Commitment]
