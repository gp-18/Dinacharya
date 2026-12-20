import datetime as dt
from typing import Literal
from uuid import UUID

from pydantic import ConfigDict, Field

from app.core.schemas import Schema

Track = Literal["dsa", "hld", "core", "lld", "oop"]
Status = Literal["todo", "doing", "done"]
Difficulty = Literal["easy", "medium", "hard"]


class PrepItem(Schema):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    track: Track
    title: str
    pattern: str
    url: str | None
    difficulty: Difficulty | None
    status: Status
    solved_on: dt.date | None
    minutes: int | None
    notes: str
    note_page_id: UUID | None


class PrepItemCreate(Schema):
    track: Track
    title: str = Field(min_length=1, max_length=200)
    pattern: str = Field(default="", max_length=60)
    url: str | None = Field(default=None, max_length=500, pattern=r"^https?://")
    difficulty: Difficulty | None = None


class PrepItemUpdate(Schema):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    pattern: str | None = Field(default=None, max_length=60)
    url: str | None = Field(default=None, max_length=500, pattern=r"^https?://")
    difficulty: Difficulty | None = None
    status: Status | None = None
    minutes: int | None = Field(default=None, ge=0, le=1000)
    notes: str | None = Field(default=None, max_length=20_000)


class Revision(Schema):
    item_id: UUID
    title: str
    pattern: str
    url: str | None
    round: int
    label: str = Field(description='"Day 1", "Day 3", "Day 7" or "Day 21"')
    due_on: dt.date
    solved_on: dt.date | None
    struggled_before: bool


class ReviewResult(Schema):
    result: Literal["solved", "struggled"]


class TrackStats(Schema):
    track: Track
    done: int
    total: int
    percent: int


class GroupStats(Schema):
    track: Track
    name: str
    done: int
    total: int


class TodayPrep(Schema):
    hld: PrepItem | None
    hld_minutes: int
    dsa: list[PrepItem] = Field(description="Today's DSA problems: solved today, then next up")
    dsa_target: int
    reviews_due: int
    lld: PrepItem | None


class MockInterview(Schema):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    date: dt.date
    kind: str
    score: int
    notes: str


class MockCreate(Schema):
    date: dt.date
    kind: str = Field(min_length=1, max_length=80)
    score: int = Field(ge=1, le=5)
    notes: str = Field(default="", max_length=5000)


class PrepBoard(Schema):
    tracks: list[TrackStats]
    groups: list[GroupStats] = Field(description="Solved / total per DSA pattern or topic group")
    dsa_this_week: int
    streak: int
    best_streak: int
    readiness: int = Field(description="Average of the track percentages, 0-100")
    revise: list[Revision]
    today: TodayPrep
    items: list[PrepItem]
    mocks: list[MockInterview]


class PrepImportResult(Schema):
    added: int
    skipped: int
