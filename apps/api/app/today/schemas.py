import datetime as dt
from typing import Literal

from pydantic import Field

from app.core.schemas import Schema


class Sun(Schema):
    sunrise: dt.time | None = Field(
        description="Local time; null during polar night or midnight sun"
    )
    sunset: dt.time | None


Condition = Literal["clear", "partly_cloudy", "cloudy", "fog", "drizzle", "rain", "snow", "storm"]


class Weather(Schema):
    """Today's weather in the profile's city, in whole degrees Celsius."""

    now_c: int
    min_c: int
    max_c: int
    condition: Condition
    label: str = Field(description='In words, e.g. "Partly cloudy"')


class Thought(Schema):
    date: dt.date
    text: str
    note: str


class Countdown(Schema):
    target_date: dt.date
    days_left: int
    readiness: int | None = Field(description="Interview prep readiness 0-100, once prep has items")


class AttentionItem(Schema):
    title: str
    meta: str
    area: str = Field(description="The page it comes from, e.g. Money")
    href: str
    tone: Literal["coral", "amber", "green", "violet", "blue"]


class ComingItem(Schema):
    title: str
    date: dt.date
    meta: str
    kind: Literal["event", "birthday", "anniversary", "reminder", "trip", "bill"]
    href: str


class TodaySummary(Schema):
    date: dt.date
    city: str
    sun: Sun
    thoughts: list[Thought] = Field(description="Today's thought, then up to 4 earlier days")
    countdown: Countdown
    attention: list[AttentionItem]
    coming: list[ComingItem] = Field(description="The next two weeks")
