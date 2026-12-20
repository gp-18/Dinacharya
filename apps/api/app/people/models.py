import datetime as dt

from sqlalchemy import Boolean, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class PersonRow(UserOwned, Base):
    """Friends and family (SPEC 6): splits, @-mentions, chores and keep-in-touch."""

    __tablename__ = "people"

    name: Mapped[str] = mapped_column(String(80))
    relation: Mapped[str] = mapped_column(String(40), default="")
    household: Mapped[bool] = mapped_column(Boolean, default=False)
    color: Mapped[str] = mapped_column(String(10), default="violet")
    keep_every_days: Mapped[int | None] = mapped_column(SmallInteger)
    last_contact_on: Mapped[dt.date | None]
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)
