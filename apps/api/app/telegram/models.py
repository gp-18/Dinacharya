import datetime as dt

from sqlalchemy import BigInteger, DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class TelegramLinkCodeRow(UserOwned, Base):
    """A one-time code from Settings that links a Telegram chat (SPEC 3.15)."""

    __tablename__ = "telegram_link_codes"

    code: Mapped[str] = mapped_column(String(12), unique=True)
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))


class TelegramUpdateRow(Base):
    """Update ids already handled, so Telegram's retries do nothing (SPEC 7)."""

    __tablename__ = "telegram_updates"

    update_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    received_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
