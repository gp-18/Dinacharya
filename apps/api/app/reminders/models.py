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
