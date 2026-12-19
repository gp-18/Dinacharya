import datetime as dt
from decimal import Decimal
from uuid import UUID

from sqlalchemy import ARRAY, DateTime, ForeignKey, Numeric, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class GoalRow(UserOwned, Base):
    __tablename__ = "goals"

    title: Mapped[str] = mapped_column(String(300))
    period: Mapped[str] = mapped_column(String(5))
    period_start: Mapped[dt.date]
    parent_id: Mapped[UUID | None] = mapped_column(ForeignKey("goals.id", ondelete="SET NULL"))
    progress_mode: Mapped[str] = mapped_column(String(6))
    target_value: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    unit: Mapped[str | None] = mapped_column(String(30))
    manual_progress: Mapped[int] = mapped_column(SmallInteger, default=0)
    status: Mapped[str] = mapped_column(String(7), default="active")
    color: Mapped[str | None] = mapped_column(String(30))
    work_days: Mapped[list[int]] = mapped_column(
        ARRAY(SmallInteger), default=lambda: [0, 1, 2, 3, 4, 5, 6]
    )


class GoalTargetRow(UserOwned, Base):
    __tablename__ = "goal_targets"

    goal_id: Mapped[UUID] = mapped_column(ForeignKey("goals.id", ondelete="CASCADE"))
    level: Mapped[str] = mapped_column(String(4))
    date: Mapped[dt.date]
    target_value: Mapped[Decimal] = mapped_column(Numeric(12, 2))


class GoalStepRow(UserOwned, Base):
    __tablename__ = "goal_steps"

    goal_id: Mapped[UUID] = mapped_column(ForeignKey("goals.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(300))
    planned_date: Mapped[dt.date | None]
    done_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    sort_order: Mapped[int] = mapped_column(default=0)


class GoalLogRow(UserOwned, Base):
    __tablename__ = "goal_logs"

    goal_id: Mapped[UUID] = mapped_column(ForeignKey("goals.id", ondelete="CASCADE"))
    date: Mapped[dt.date]
    value: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    source: Mapped[str] = mapped_column(String(12))
    todo_id: Mapped[UUID | None] = mapped_column(ForeignKey("todos.id", ondelete="CASCADE"))
