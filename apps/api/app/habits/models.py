"""Habits (SPEC 3.8, 6)."""

import datetime as dt
from uuid import UUID

from sqlalchemy import Boolean, ForeignKey, SmallInteger, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class HabitRow(UserOwned, Base):
    __tablename__ = "habits"

    name: Mapped[str] = mapped_column(String(80))
    color: Mapped[str] = mapped_column(String(10), default="violet")
    frequency: Mapped[str] = mapped_column(String(12), default="daily")
    times_per_week: Mapped[int] = mapped_column(SmallInteger, default=3)
    weekdays: Mapped[list[int]] = mapped_column(ARRAY(SmallInteger), default=list)  # ISO 1..7
    target_count: Mapped[int] = mapped_column(SmallInteger, default=1)
    unit: Mapped[str | None] = mapped_column(String(20))
    remind_at: Mapped[dt.time | None]
    source: Mapped[str] = mapped_column(String(8), default="manual")
    start_date: Mapped[dt.date]
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)
    routine_id: Mapped[UUID | None] = mapped_column(ForeignKey("routines.id", ondelete="SET NULL"))
    routine_order: Mapped[int] = mapped_column(SmallInteger, default=0)


class HabitLogRow(UserOwned, Base):
    __tablename__ = "habit_logs"
    __table_args__ = (UniqueConstraint("habit_id", "log_date", name="habit_log_once"),)

    habit_id: Mapped[UUID] = mapped_column(ForeignKey("habits.id", ondelete="CASCADE"))
    log_date: Mapped[dt.date]
    count: Mapped[int] = mapped_column(SmallInteger, default=1)


class HabitFreezeRow(UserOwned, Base):
    """A missed day kept in the streak with one of the month's two freezes."""

    __tablename__ = "habit_freezes"
    __table_args__ = (UniqueConstraint("habit_id", "day", name="habit_freeze_once"),)

    habit_id: Mapped[UUID] = mapped_column(ForeignKey("habits.id", ondelete="CASCADE"))
    day: Mapped[dt.date]


class HabitSkipRow(UserOwned, Base):
    """A day planned off (travel, rest): the streak pauses instead of breaking."""

    __tablename__ = "habit_skips"
    __table_args__ = (UniqueConstraint("habit_id", "day", name="habit_skip_once"),)

    habit_id: Mapped[UUID] = mapped_column(ForeignKey("habits.id", ondelete="CASCADE"))
    day: Mapped[dt.date]
