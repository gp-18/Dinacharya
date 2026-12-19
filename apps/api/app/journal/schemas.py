import datetime as dt
from typing import Literal

from pydantic import Field

from app.core.schemas import Schema

Answer = Field(default=None, max_length=5000)
MoodValue = Literal[1, 2, 3, 4, 5]


class JournalWrite(Schema):
    """Send only what changed; the rest of the day's entry stays."""

    mood: MoodValue | None = None
    good: str | None = Answer
    bad: str | None = Answer
    improved: str | None = Answer
    thankful: str | None = Answer
    future_note: str | None = Answer


class JournalEntry(Schema):
    date: dt.date
    exists: bool
    mood: MoodValue | None
    good: str
    bad: str
    improved: str
    thankful: str
    future_note: str


class EntrySummary(Schema):
    date: dt.date
    mood: MoodValue | None
    first_line: str


class EntryPage(Schema):
    items: list[EntrySummary]
    next_before: dt.date | None = Field(description="Pass as `before` for older entries")


class DayMood(Schema):
    date: dt.date
    mood: MoodValue | None


class MoodPeriod(Schema):
    start: dt.date
    end: dt.date
    average: float | None
    word: str | None
    days: list[DayMood]
    best: DayMood | None
    worst: DayMood | None


class WeekMood(Schema):
    start: dt.date
    average: float | None


class MoodOverview(Schema):
    week: MoodPeriod
    month: MoodPeriod
    last30: list[DayMood]
    weeks: list[WeekMood] = Field(description="The last 8 weeks, oldest first")
    year: list[DayMood] = Field(description="Days of `year` with a mood")
    streak: int
    written_days: int
