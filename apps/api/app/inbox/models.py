from datetime import datetime

from sqlalchemy import DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class InboxItemRow(UserOwned, Base):
    __tablename__ = "inbox_items"

    text: Mapped[str] = mapped_column(String(1000))
    source: Mapped[str] = mapped_column(String(10))
    captured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    sorted_to: Mapped[str | None] = mapped_column(String(7))
    sorted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
