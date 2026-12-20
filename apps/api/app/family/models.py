"""Family (SPEC 3.13): chores that rotate, shared lists and plants."""

import datetime as dt
from uuid import UUID

from sqlalchemy import Boolean, ForeignKey, SmallInteger, String, Uuid
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class ChoreRow(UserOwned, Base):
    """Whose turn: member_ids take turns, changing every day or every week."""

    __tablename__ = "chores"

    title: Mapped[str] = mapped_column(String(80))
    member_ids: Mapped[list[UUID]] = mapped_column(ARRAY(Uuid), default=list)
    every: Mapped[str] = mapped_column(String(4), default="week")  # day | week
    start_date: Mapped[dt.date]
    done_for: Mapped[dt.date | None]  # the start of the turn last marked done
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)


class ListRow(UserOwned, Base):
    __tablename__ = "lists"

    name: Mapped[str] = mapped_column(String(60))
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)


class ListItemRow(UserOwned, Base):
    __tablename__ = "list_items"

    list_id: Mapped[UUID] = mapped_column(ForeignKey("lists.id", ondelete="CASCADE"), index=True)
    text: Mapped[str] = mapped_column(String(120))
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)


class PlantRow(UserOwned, Base):
    __tablename__ = "plants"

    name: Mapped[str] = mapped_column(String(60))
    every_days: Mapped[int] = mapped_column(SmallInteger, default=3)
    last_watered_on: Mapped[dt.date | None]
    person_id: Mapped[UUID | None] = mapped_column(ForeignKey("people.id", ondelete="SET NULL"))
