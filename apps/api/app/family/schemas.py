import datetime as dt
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.core.schemas import Schema

Color = Literal["violet", "blue", "green", "amber", "coral", "sky"]


class Person(Schema):
    id: UUID
    name: str
    relation: str
    household: bool
    color: Color
    keep_every_days: int | None
    last_contact_on: dt.date | None
    contact_due_on: dt.date | None = Field(description="Next keep-in-touch day, if a rhythm is set")


class PersonCreate(Schema):
    name: str = Field(min_length=1, max_length=80)
    relation: str = Field(default="", max_length=40)
    household: bool = False
    color: Color = "violet"
    keep_every_days: int | None = Field(default=None, ge=1, le=365)


class PersonUpdate(Schema):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    relation: str | None = Field(default=None, max_length=40)
    household: bool | None = None
    color: Color | None = None
    keep_every_days: int | None = Field(default=None, ge=1, le=365)
    last_contact_on: dt.date | None = None


class Chore(Schema):
    id: UUID
    title: str
    member_ids: list[UUID]
    every: Literal["day", "week"]
    turn_id: UUID | None = Field(description="Whose turn it is now")
    next_id: UUID | None
    done: bool = Field(description="Done for the current turn")


class ChoreCreate(Schema):
    title: str = Field(min_length=1, max_length=80)
    member_ids: list[UUID] = Field(min_length=1, max_length=12)
    every: Literal["day", "week"] = "week"


class ChoreUpdate(Schema):
    title: str | None = Field(default=None, min_length=1, max_length=80)
    member_ids: list[UUID] | None = Field(default=None, min_length=1, max_length=12)
    every: Literal["day", "week"] | None = None


class ListItem(Schema):
    id: UUID
    text: str
    done: bool


class SharedList(Schema):
    id: UUID
    name: str
    items: list[ListItem]


class ListCreate(Schema):
    name: str = Field(min_length=1, max_length=60)


class ListItemCreate(Schema):
    text: str = Field(min_length=1, max_length=120)


class ListItemUpdate(Schema):
    text: str | None = Field(default=None, min_length=1, max_length=120)
    done: bool | None = None


class FromMeals(Schema):
    week_start: dt.date


class Plant(Schema):
    id: UUID
    name: str
    every_days: int
    last_watered_on: dt.date | None
    person_id: UUID | None
    due_on: dt.date
    days_until: int = Field(description="Negative when late")


class PlantCreate(Schema):
    name: str = Field(min_length=1, max_length=60)
    every_days: int = Field(default=3, ge=1, le=60)
    person_id: UUID | None = None


class PlantUpdate(Schema):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    every_days: int | None = Field(default=None, ge=1, le=60)
    person_id: UUID | None = None


class FamilyBoard(Schema):
    people: list[Person]
    chores: list[Chore]
    lists: list[SharedList]
    plants: list[Plant]
