"""The 52-week savings challenge: ₹75 in week 1 rising to ₹1,00,000 in all (SPEC 3.16, 6)."""

import datetime as dt
from uuid import UUID

from sqlalchemy import ForeignKey, SmallInteger, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class SavingsChallengeRow(UserOwned, Base):
    """One challenge per person; the amounts are fixed (app.savings.plan)."""

    __tablename__ = "savings_challenges"
    __table_args__ = (UniqueConstraint("user_id", name="savings_one_challenge"),)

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
