import datetime as dt
from typing import Literal, Self
from uuid import UUID

from pydantic import ConfigDict, Field, model_validator

from app.core.schemas import Amount, Label, Schema, Title

Scene = Literal["hills", "beach", "city", "desert", "lake", "snow"]


class PackingItem(Schema):
    text: Title
    done: bool = False


class _Dates(Schema):
    @model_validator(mode="after")
    def _ordered(self) -> Self:
        start, end = getattr(self, "start_date", None), getattr(self, "end_date", None)
        if start and end and end < start:
            raise ValueError("A trip can't end before it starts")
        return self


class TripCreate(_Dates):
    title: Title
    note: Title | None = None
    start_date: dt.date | None = None
    end_date: dt.date | None = None
    scene: Scene = "hills"
    budget: Amount | None = Field(default=None, ge=0)
    booking: Label | None = Field(default=None, description='e.g. "Train booked"')
    packing: list[PackingItem] = Field(default_factory=list, max_length=200)


class TripUpdate(_Dates):
    """Only the fields sent are changed; send the whole packing list to change it."""

    title: Title | None = None
    note: Title | None = None
    start_date: dt.date | None = None
    end_date: dt.date | None = None
    scene: Scene | None = None
    budget: Amount | None = Field(default=None, ge=0)
    booking: Label | None = None
    packing: list[PackingItem] | None = Field(default=None, max_length=200)


class Trip(Schema):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    note: str | None
    start_date: dt.date | None
    end_date: dt.date | None
    scene: Scene
    budget: Amount | None
    booking: str | None
    packing: list[PackingItem]
