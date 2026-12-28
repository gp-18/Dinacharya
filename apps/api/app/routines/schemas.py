import datetime as dt
from uuid import UUID

from pydantic import Field

from app.core.schemas import Schema


class RoutineSave(Schema):
    name: str = Field(min_length=1, max_length=60)
    remind_at: dt.time | None = Field(
        default=None, description="One reminder for all of it, instead of each habit's own"
    )
    habit_ids: list[UUID] = Field(
        min_length=1,
        max_length=30,
        description="In checklist order; a habit in another routine moves to this one",
    )


class Routine(Schema):
    id: UUID
    name: str
    remind_at: dt.time | None
    habit_ids: list[UUID]
