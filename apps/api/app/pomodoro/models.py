import datetime as dt
from typing import Any
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, SmallInteger, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class PomodoroSessionRow(UserOwned, Base):
    """A finished (or stopped) Pomodoro session (SPEC 6, 7): the client times it."""

    __tablename__ = "pomodoro_sessions"

    todo_id: Mapped[UUID | None] = mapped_column(ForeignKey("todos.id", ondelete="SET NULL"))
    goal_id: Mapped[UUID | None] = mapped_column(ForeignKey("goals.id", ondelete="SET NULL"))
    kind: Mapped[str] = mapped_column(String(5))
    started_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    planned_min: Mapped[int] = mapped_column(SmallInteger)
    # Minutes on the clock, pauses excluded; null on rows saved before it existed.
    focused_min: Mapped[int | None] = mapped_column(SmallInteger)
    completed: Mapped[bool] = mapped_column(default=True)
    steps: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    sound: Mapped[str | None] = mapped_column(String(10))

    @property
    def minutes(self) -> int:
        """Focused minutes: what the timer reported, else (older rows) end minus start."""
        if self.focused_min is not None:
            return self.focused_min
        return max(0, round((self.ended_at - self.started_at).total_seconds() / 60))


class FocusAlarmRow(UserOwned, Base):
    """When the running focus session or break ends: the cron pushes it to the phone, which
    may be locked (a sleeping page can't). One per user; pausing or stopping deletes it."""

    __tablename__ = "focus_alarms"
    __table_args__ = (UniqueConstraint("user_id", name="focus_alarm_one_per_user"),)

    fire_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(String(300))
    kind: Mapped[str] = mapped_column(String(5), default="focus")  # focus holds reminders
