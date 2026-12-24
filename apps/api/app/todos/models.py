import datetime as dt
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, SmallInteger, String, Text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class TodoRow(UserOwned, Base):
    __tablename__ = "todos"

    title: Mapped[str] = mapped_column(String(300))
    notes: Mapped[str] = mapped_column(Text, default="")
    date: Mapped[dt.date]
    time: Mapped[dt.time | None]
    source: Mapped[str] = mapped_column(String(4))
    goal_id: Mapped[UUID | None] = mapped_column(ForeignKey("goals.id", ondelete="SET NULL"))
    goal_target_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("goal_targets.id", ondelete="SET NULL")
    )
    goal_step_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("goal_steps.id", ondelete="SET NULL")
    )
    est_minutes: Mapped[int | None] = mapped_column(SmallInteger)
    actual_minutes: Mapped[int] = mapped_column(SmallInteger, default=0)
    priority: Mapped[int] = mapped_column(SmallInteger, default=0)
    tags: Mapped[list[str]] = mapped_column(ARRAY(String(40)), default=list)
    pinned: Mapped[bool] = mapped_column(default=False)
    pomodoros_planned: Mapped[int] = mapped_column(SmallInteger, default=0)
    smaller_version_of: Mapped[UUID | None] = mapped_column(
        ForeignKey("todos.id", ondelete="SET NULL")
    )
    done_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    dismissed_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    moved_from_date: Mapped[dt.date | None]
    times_moved: Mapped[int] = mapped_column(SmallInteger, default=0)  # put off to a later day
