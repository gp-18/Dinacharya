import datetime as dt

from sqlalchemy import ARRAY, Date, Integer, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class EventRow(UserOwned, Base):
    """Events, birthdays, anniversaries and reminders (SPEC 3.3, 3.13, 6)."""

    __tablename__ = "events"

    title: Mapped[str] = mapped_column(String(300))
    kind: Mapped[str] = mapped_column(String(11))
    start_date: Mapped[dt.date]
    time: Mapped[dt.time | None]
    end_date: Mapped[dt.date | None]  # the last day, when it isn't the first
    end_time: Mapped[dt.time | None]
    # The zone the dates and times above are in. Null: the user's own (SPEC 3.3).
    tz: Mapped[str | None] = mapped_column(String(64))
    rrule: Mapped[str | None] = mapped_column(String(200))
    skip_dates: Mapped[list[dt.date]] = mapped_column(ARRAY(Date), default=list)
    remind_offsets: Mapped[list[int]] = mapped_column(ARRAY(Integer), default=list)
    note: Mapped[str] = mapped_column(String(1000), default="")
    gift_year: Mapped[int | None] = mapped_column(SmallInteger)
