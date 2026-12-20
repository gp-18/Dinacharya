import datetime as dt
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.core.schemas import Schema

BookStatus = Literal["reading", "next", "done"]
Color = Literal["violet", "blue", "green", "amber", "coral", "sky"]


class Book(Schema):
    id: UUID
    title: str
    author: str
    total_pages: int
    current_page: int
    chapter: str
    status: BookStatus
    color: Color
    started_on: dt.date | None
    finished_on: dt.date | None
    percent: int
    finish_on: dt.date | None = Field(description="Estimated finish at your recent pace")


class BookCreate(Schema):
    title: str = Field(min_length=1, max_length=200)
    author: str = Field(default="", max_length=120)
    total_pages: int = Field(ge=1, le=10_000)
    status: BookStatus = "next"
    color: Color = "violet"


class BookUpdate(Schema):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    author: str | None = Field(default=None, max_length=120)
    total_pages: int | None = Field(default=None, ge=1, le=10_000)
    current_page: int | None = Field(default=None, ge=0, le=10_000)
    chapter: str | None = Field(default=None, max_length=120)
    status: BookStatus | None = None
    color: Color | None = None


class PagesLog(Schema):
    pages: int = Field(ge=-1000, le=1000, description="Negative to correct a mistake")
    date: dt.date | None = Field(default=None, description="Defaults to today")


class BookOrder(Schema):
    ids: list[UUID] = Field(max_length=500)


class LearningLog(Schema):
    id: UUID
    topic: str
    color: Color
    date: dt.date
    minutes: int
    title: str
    note: str


class LearningCreate(Schema):
    topic: str = Field(min_length=1, max_length=40)
    minutes: int = Field(ge=1, le=600)
    title: str = Field(min_length=1, max_length=160)
    note: str = Field(default="", max_length=2000)
    date: dt.date | None = None


class TopicStat(Schema):
    name: str
    color: Color
    minutes: int = Field(description="Over the 12-week heatmap")


class HeatDay(Schema):
    date: dt.date
    minutes: int


class LibraryBoard(Schema):
    reading: list[Book]
    up_next: list[Book]
    finished: list[Book] = Field(description="The 10 most recent")
    finished_this_year: int
    pages_today: int
    pages_target: int
    pace: float = Field(description="Pages a day over the last 14 days")
    reading_streak: int
    learning: list[LearningLog] = Field(description="The 30 most recent")
    topics: list[TopicStat]
    heatmap: list[HeatDay] = Field(description="84 days ending today")
    learning_streak: int
