"""The 52-week savings challenge (SPEC 3.16, 6)."""

import datetime as dt
from uuid import UUID

from sqlalchemy import ForeignKey, Integer, SmallInteger, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class SavingsChallengeRow(UserOwned, Base):
    """A ladder from `start_amount` in week 1 to `goal_amount` saved after 52 weeks."""

    __tablename__ = "savings_challenges"

    title: Mapped[str] = mapped_column(String(80))
    start_amount: Mapped[int] = mapped_column(Integer)
    goal_amount: Mapped[int] = mapped_column(Integer)
    start_date: Mapped[dt.date]  # a Monday


class SavingsDepositRow(UserOwned, Base):
    """One week's box ticked. Boxes can be ticked in any order, once each."""

    __tablename__ = "savings_deposits"
    __table_args__ = (UniqueConstraint("challenge_id", "week", name="savings_week_once"),)

    challenge_id: Mapped[UUID] = mapped_column(
        ForeignKey("savings_challenges.id", ondelete="CASCADE")
    )
    week: Mapped[int] = mapped_column(SmallInteger)
    saved_on: Mapped[dt.date]
