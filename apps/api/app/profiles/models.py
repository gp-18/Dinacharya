from datetime import date, time
from typing import Any

from sqlalchemy import BigInteger, SmallInteger, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class ProfileRow(UserOwned, Base):
    __tablename__ = "profiles"

    display_name: Mapped[str] = mapped_column(String(80))
    city: Mapped[str] = mapped_column(String(80))
    lat: Mapped[float]
    lng: Mapped[float]
    timezone: Mapped[str] = mapped_column(String(64))
    currency: Mapped[str] = mapped_column(String(3))
    week_start: Mapped[int] = mapped_column(SmallInteger)
    targets: Mapped[dict[str, Any]] = mapped_column(JSONB)
    pomodoro: Mapped[dict[str, Any]] = mapped_column(JSONB)
    notify: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    digest_time: Mapped[time]
    telegram_chat_id: Mapped[int | None] = mapped_column(BigInteger)
    apply_target_date: Mapped[date]
    focus_capacity_ratio: Mapped[float]
    best_hours_on: Mapped[bool]
    theme: Mapped[str] = mapped_column(String(10))
