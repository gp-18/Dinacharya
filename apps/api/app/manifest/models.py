"""Manifestation: free-written manifestations and the daily 3-6-9 practice."""

import datetime as dt

from sqlalchemy import DateTime, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class ManifestationRow(UserOwned, Base):
    __tablename__ = "manifestations"

    body: Mapped[str] = mapped_column(Text)
    # Mine to order: lowest first. A new one gets 0 too, and being the newest it goes on top.
    position: Mapped[int] = mapped_column(Integer, default=0)
    manifested_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))


class ManifestDayRow(UserOwned, Base):
    """One day's 3-6-9: the line, written 3 times in the morning, 6 in the afternoon and 9 in
    the evening."""

    __tablename__ = "manifest_days"
    __table_args__ = (UniqueConstraint("user_id", "day", name="manifest_day_once"),)

    day: Mapped[dt.date]
    affirmation: Mapped[str] = mapped_column(String(300), default="")
    morning: Mapped[list[str]] = mapped_column(ARRAY(String(300)), default=list)
    afternoon: Mapped[list[str]] = mapped_column(ARRAY(String(300)), default=list)
    evening: Mapped[list[str]] = mapped_column(ARRAY(String(300)), default=list)
