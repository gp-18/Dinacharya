"""Health and self-care (SPEC 3.9, 6)."""

import datetime as dt
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    SmallInteger,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class DailyLogRow(UserOwned, Base):
    __tablename__ = "daily_logs"
    __table_args__ = (UniqueConstraint("user_id", "log_date", name="daily_log_once"),)

    log_date: Mapped[dt.date]
    water: Mapped[int] = mapped_column(SmallInteger, default=0)
    steps: Mapped[int] = mapped_column(Integer, default=0)
    sleep_hours: Mapped[Decimal | None] = mapped_column(Numeric(3, 1))
    energy: Mapped[int | None] = mapped_column(SmallInteger)


class WorkoutRow(UserOwned, Base):
    __tablename__ = "workouts"
    __table_args__ = (UniqueConstraint("user_id", "workout_date", name="workout_once"),)

    workout_date: Mapped[dt.date]
    title: Mapped[str] = mapped_column(String(80), default="Workout")
    exercises: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    done_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))


class SelfCareItemRow(UserOwned, Base):
    __tablename__ = "self_care_items"

    name: Mapped[str] = mapped_column(String(80))
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)


class SelfCareLogRow(UserOwned, Base):
    __tablename__ = "self_care_logs"
    __table_args__ = (UniqueConstraint("item_id", "log_date", name="self_care_once"),)

    item_id: Mapped[UUID] = mapped_column(ForeignKey("self_care_items.id", ondelete="CASCADE"))
    log_date: Mapped[dt.date]


class MealRow(UserOwned, Base):
    __tablename__ = "meal_plans"
    __table_args__ = (UniqueConstraint("user_id", "week_start", "day", "meal", name="meal_slot"),)

    week_start: Mapped[dt.date]  # a Sunday
    day: Mapped[int] = mapped_column(SmallInteger)  # ISO 1..7
    meal: Mapped[str] = mapped_column(String(9))
    dish: Mapped[str] = mapped_column(String(120))
    ingredients: Mapped[list[str]] = mapped_column(ARRAY(String(60)), default=list)
