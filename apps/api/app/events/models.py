import datetime as dt

from sqlalchemy import ARRAY, Integer, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class EventRow(UserOwned, Base):
    """Events, birthdays, anniversaries and reminders (SPEC 3.3, 3.13, 6)."""

    __tablename__ = "events"

    title: Mapped[str] = mapped_column(String(300))
    kind: Mapped[str] = mapped_column(String(11))
    start_date: Mapped[dt.date]
    time: Mapped[dt.time | None]
    rrule: Mapped[str | None] = mapped_column(String(200))
    remind_offsets: Mapped[list[int]] = mapped_column(ARRAY(Integer), default=list)
    note: Mapped[str] = mapped_column(String(1000), default="")
    gift_year: Mapped[int | None] = mapped_column(SmallInteger)
