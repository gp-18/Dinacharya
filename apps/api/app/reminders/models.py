import datetime as dt
from uuid import UUID

from sqlalchemy import DateTime, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class NotificationLogRow(UserOwned, Base):
    """One reminder sent (SPEC 6, 7). The unique key makes sending idempotent."""

    __tablename__ = "notification_log"
    __table_args__ = (
        UniqueConstraint(
            "source", "source_id", "occurrence", "offset_min", name="notification_once"
        ),
    )

    source: Mapped[str] = mapped_column(String(20))
    source_id: Mapped[UUID]
    occurrence: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    offset_min: Mapped[int] = mapped_column(Integer)
    channels: Mapped[str] = mapped_column(String(40), default="")


class ReminderSnoozeRow(UserOwned, Base):
    """ "Snooze 10 min" from a notification: the same reminder again at `fire_at`."""

    __tablename__ = "reminder_snoozes"

    token_hash: Mapped[str] = mapped_column(String(64), unique=True)  # one snooze per message
    source: Mapped[str] = mapped_column(String(20))
    source_id: Mapped[UUID]
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(String(500))
    url: Mapped[str] = mapped_column(String(200))
    fire_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
