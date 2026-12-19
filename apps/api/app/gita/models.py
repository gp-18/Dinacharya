import datetime as dt

from sqlalchemy import Date, SmallInteger
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class GitaReadRow(UserOwned, Base):
    """'Mark as read' for one day's verse; feeds the reading streak."""

    __tablename__ = "gita_reads"

    read_on: Mapped[dt.date] = mapped_column(Date)
    chapter: Mapped[int] = mapped_column(SmallInteger)
    verse: Mapped[int] = mapped_column(SmallInteger)
