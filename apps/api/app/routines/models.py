"""Routines (SPEC 3.8): habits done together, as one checklist with one reminder."""

import datetime as dt

from sqlalchemy import SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class RoutineRow(UserOwned, Base):
    __tablename__ = "routines"

    name: Mapped[str] = mapped_column(String(60))
    remind_at: Mapped[dt.time | None]
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)
