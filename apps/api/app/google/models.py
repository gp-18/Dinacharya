import datetime as dt
from typing import Any
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class GoogleLinkRow(UserOwned, Base):
    """The connected Google account: one per user."""

    __tablename__ = "google_links"

    refresh_token: Mapped[str] = mapped_column(Text)  # encrypted (app/google/oauth.py)
    account: Mapped[str] = mapped_column(String(300))
    sync_token: Mapped[str | None] = mapped_column(Text)
    synced_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    signed_out: Mapped[bool] = mapped_column(default=False)
    problem: Mapped[str | None] = mapped_column(String(300))
    notice: Mapped[str | None] = mapped_column(String(500))


class GoogleEventRow(UserOwned, Base):
    """Which Google event an event is, and what both sides last agreed on.

    `event_id` turns null when the event is deleted here (the foreign key does it), which
    leaves the deletion waiting to reach Google. An event has changes to send when its
    `updated_at` isn't `seen_at`.
    """

    __tablename__ = "google_events"

    event_id: Mapped[UUID | None] = mapped_column(ForeignKey("events.id", ondelete="SET NULL"))
    google_id: Mapped[str] = mapped_column(String(1024))
    base: Mapped[dict[str, Any]] = mapped_column(JSONB)
    seen_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
