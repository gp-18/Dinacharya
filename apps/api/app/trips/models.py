import datetime as dt
from decimal import Decimal
from typing import Any

from sqlalchemy import Numeric, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class TripRow(UserOwned, Base):
    """A trip postcard (SPEC 3.4): dates, budget, packing list."""

    __tablename__ = "trips"

    title: Mapped[str] = mapped_column(String(300))
    note: Mapped[str | None] = mapped_column(String(300))
    start_date: Mapped[dt.date | None]
    end_date: Mapped[dt.date | None]
    scene: Mapped[str] = mapped_column(String(10), default="hills")
    budget: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    booking: Mapped[str | None] = mapped_column(String(30))
    packing: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
