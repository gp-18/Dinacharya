"""IPOs (SPEC 3.17): one shared feed of market figures, and each person's applications."""

import datetime as dt
from decimal import Decimal
from typing import Any

from sqlalchemy import DateTime, Numeric, SmallInteger, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned

FEED_ID = 1


class IpoFeedRow(Base):
    """The latest good update: public market figures, not anyone's data, so it has no
    user_id. RLS is on with no policy: only the API reads it."""

    __tablename__ = "ipo_feed"

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    ipos: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
    failed: Mapped[list[str]] = mapped_column(JSONB)
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class IpoApplicationRow(UserOwned, Base):
    """One bid for an IPO, then its allotment and sale. One per IPO per person."""

    __tablename__ = "ipo_applications"
    __table_args__ = (UniqueConstraint("user_id", "ipo_name", name="ipo_applied_once"),)

    ipo_name: Mapped[str] = mapped_column(String(120))
    segment: Mapped[str] = mapped_column(String(10))
    lots: Mapped[int] = mapped_column(SmallInteger)
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    status: Mapped[str] = mapped_column(String(12), default="applied")
    shares: Mapped[int | None]
    open_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    sold_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    sold_on: Mapped[dt.date | None]
