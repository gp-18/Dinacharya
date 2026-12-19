import datetime as dt
import uuid

from sqlalchemy import Date, ForeignKey, String, Time
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class TimeBlockRow(UserOwned, Base):
    """A block on the "Your day" timeline (SPEC 3.1, 6)."""

    __tablename__ = "time_blocks"

    date: Mapped[dt.date] = mapped_column(Date)
    start_time: Mapped[dt.time] = mapped_column(Time)
    end_time: Mapped[dt.time] = mapped_column(Time)
    title: Mapped[str] = mapped_column(String(300))
    kind: Mapped[str] = mapped_column(String(10))
    todo_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("todos.id", ondelete="SET NULL"))
