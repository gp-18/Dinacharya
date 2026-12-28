"""Year in review (SPEC 3.5)."""

import datetime as dt

from pydantic import Field

from app.core.schemas import Amount, Schema


class Named(Schema):
    name: str
    count: int


class Spend(Schema):
    name: str
    amount: Amount


class BestDay(Schema):
    date: dt.date
    good: str = Field(description="The first line of what went well")


class CameTrue(Schema):
    body: str
    date: dt.date


class YearReview(Schema):
    year: int
    complete: bool = Field(description="False while the year is still running")
    focus_minutes: int
    focus_sessions: int
    best_focus_month: int | None = Field(description="1-12")
    todos_done: int
    habit_checkins: int
    top_habits: list[Named]
    journal_entries: int
    average_mood: float | None
    best_days: list[BestDay] = Field(description="Up to 3 days with mood 5, newest first")
    spent: Amount
    earned: Amount
    saved_percent: int | None
    top_categories: list[Spend]
    books_finished: list[str]
    pages_read: int
    shlokas_read: int
    three_six_nine_days: int = Field(description="Days with all 18 lines written")
    manifested: list[CameTrue]
