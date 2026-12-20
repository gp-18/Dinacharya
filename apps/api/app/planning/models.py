"""Plan my day and Sunday weekly planning (SPEC 3.14, 6)."""

import datetime as dt
from uuid import UUID

from sqlalchemy import DateTime, SmallInteger, Text, UniqueConstraint, Uuid
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class DayPlanRow(UserOwned, Base):
    __tablename__ = "day_plans"
    __table_args__ = (UniqueConstraint("user_id", "date", name="day_plan_once"),)

    date: Mapped[dt.date]
    top_three: Mapped[list[UUID]] = mapped_column(ARRAY(Uuid), default=list)
    planned_minutes: Mapped[int] = mapped_column(SmallInteger, default=0)
    capacity_minutes: Mapped[int] = mapped_column(SmallInteger, default=0)
    planned_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))


class WeeklyPlanRow(UserOwned, Base):
    __tablename__ = "weekly_plans"
    __table_args__ = (UniqueConstraint("user_id", "week_start", name="weekly_plan_once"),)

    week_start: Mapped[dt.date]
    lesson: Mapped[str] = mapped_column(Text, default="")
    days_off: Mapped[list[int]] = mapped_column(ARRAY(SmallInteger), default=list)  # ISO 1..7
    locked_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
