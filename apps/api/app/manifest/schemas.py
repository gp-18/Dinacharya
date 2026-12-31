import datetime as dt
from typing import Annotated
from uuid import UUID

from pydantic import Field, StringConstraints

from app.core.schemas import Schema

# A written line may be empty (not written yet); the stored line keeps its place.
Line = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]
Body = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]

GOALS = {"morning": 3, "afternoon": 6, "evening": 9}


class Manifestation(Schema):
    id: UUID
    body: str
    manifested_at: dt.datetime | None = Field(description="When it came true; null until then")
    created_at: dt.datetime


class ManifestationCreate(Schema):
    body: Body


class ManifestationUpdate(Schema):
    """Only the fields sent change."""

    body: Body | None = None
    manifested: bool | None = Field(default=None, description="Mark it as come true, or undo")


class ManifestationOrder(Schema):
    ids: list[UUID] = Field(max_length=500)


class ManifestDay(Schema):
    """One day's 3-6-9."""

    date: dt.date
    affirmation: str
    morning: list[str]
    afternoon: list[str]
    evening: list[str]
    written: int = Field(description="Lines written so far, out of 18")
    complete: bool
    editable: bool = Field(description="Only today can be written")


class ManifestDayWrite(Schema):
    """Only the parts sent change. Lists keep their places: an empty string is a line not
    written yet."""

    affirmation: Line | None = None
    morning: list[Line] | None = Field(default=None, max_length=3)
    afternoon: list[Line] | None = Field(default=None, max_length=6)
    evening: list[Line] | None = Field(default=None, max_length=9)


class DayDot(Schema):
    date: dt.date
    written: int


class ManifestOverview(Schema):
    today: ManifestDay
    streak: int = Field(description="Days in a row with all 18 lines, up to today")
    best_streak: int
    recent: list[DayDot] = Field(description="The last 14 days, oldest first")
