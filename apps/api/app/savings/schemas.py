import datetime as dt
from typing import Annotated

from pydantic import Field

from app.core.schemas import Schema
from app.savings.plan import WEEKS

WeekNo = Annotated[int, Field(ge=1, le=WEEKS)]


class SavingsStart(Schema):
    start_date: dt.date | None = Field(
        default=None, description="Week 1 starts on the Sunday on or before this. Default: today"
    )


class SavingsWeek(Schema):
    week: int
    amount: int
    starts_on: dt.date = Field(description="Sunday")
    due_on: dt.date = Field(description="Saturday: the reminder goes at 8 pm if it's still open")
    saved_on: dt.date | None


class SavingsChallenge(Schema):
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
