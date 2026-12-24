import datetime as dt
from typing import Annotated, Self
from uuid import UUID

from pydantic import Field, StringConstraints, model_validator

from app.core.schemas import Schema
from app.savings.plan import UNIT, WEEKS

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Rupees = Annotated[int, Field(ge=UNIT, le=10_000_000, multiple_of=UNIT)]
WeekNo = Annotated[int, Field(ge=1, le=WEEKS)]


class SavingsChallengeCreate(Schema):
    title: Name
    start_amount: Rupees = Field(description="Week 1's amount, in whole rupees")
    goal_amount: Rupees = Field(description="What the 52 weeks add up to")
    start_date: dt.date | None = Field(
        default=None, description="Week 1 starts on the Monday on or before this. Default: today"
    )

    @model_validator(mode="after")
    def _reachable(self) -> Self:
        if self.goal_amount < WEEKS * self.start_amount:
            raise ValueError(f"The goal must be at least {WEEKS} times the first week's amount")
        return self


class SavingsChallengeUpdate(Schema):
    title: Name


class SavingsWeek(Schema):
    week: int
    amount: int
    starts_on: dt.date
    saved_on: dt.date | None


class SavingsChallenge(Schema):
    id: UUID
    title: str
    start_amount: int
    goal_amount: int
    start_date: dt.date
    end_date: dt.date
    current_week: int | None = Field(description="1 to 52 while it runs, else null")
    saved: int = Field(description="Sum of the ticked weeks")
    weeks_saved: int
    weeks_owed: int = Field(
        description="Boxes still to tick to be caught up, this week included (0 = on track)"
    )
    owed_amount: int = Field(description="What those boxes add up to (the smallest open weeks)")
    next_week: int | None = Field(description="The first open week, null when all are ticked")
    weeks: list[SavingsWeek]
