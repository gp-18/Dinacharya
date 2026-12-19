"""Journal (SPEC 3.12, 6): one entry per day with five answers and a mood."""

import datetime as dt

from sqlalchemy import SmallInteger, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class JournalEntryRow(UserOwned, Base):
    __tablename__ = "journal_entries"
    __table_args__ = (UniqueConstraint("user_id", "entry_date", name="journal_one_per_day"),)

    entry_date: Mapped[dt.date]
    mood: Mapped[int | None] = mapped_column(SmallInteger)
    good: Mapped[str] = mapped_column(Text, default="")
    bad: Mapped[str] = mapped_column(Text, default="")
    improved: Mapped[str] = mapped_column(Text, default="")
    thankful: Mapped[str] = mapped_column(Text, default="")
    future_note: Mapped[str] = mapped_column(Text, default="")
