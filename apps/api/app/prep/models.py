"""Interview prep (SPEC 3.7, 6)."""

import datetime as dt
from uuid import UUID

from sqlalchemy import ForeignKey, Integer, SmallInteger, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class PrepItemRow(UserOwned, Base):
    """A DSA problem or a topic in one of the other tracks."""

    __tablename__ = "prep_items"

    track: Mapped[str] = mapped_column(String(4))  # dsa | hld | core | lld | oop
    title: Mapped[str] = mapped_column(String(200))
    pattern: Mapped[str] = mapped_column(String(60), default="")  # DSA pattern or topic group
    url: Mapped[str | None] = mapped_column(String(500))
    difficulty: Mapped[str | None] = mapped_column(String(6))  # easy | medium | hard
    status: Mapped[str] = mapped_column(String(5), default="todo")  # todo | doing | done
    solved_on: Mapped[dt.date | None]
    minutes: Mapped[int | None] = mapped_column(SmallInteger)
    notes: Mapped[str] = mapped_column(Text, default="")
    note_page_id: Mapped[UUID | None] = mapped_column(ForeignKey("pages.id", ondelete="SET NULL"))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class PrepReviewRow(UserOwned, Base):
    """One spaced revision of a solved problem; open while done_on is null."""

    __tablename__ = "prep_reviews"

    item_id: Mapped[UUID] = mapped_column(ForeignKey("prep_items.id", ondelete="CASCADE"))
    due_on: Mapped[dt.date]
    round: Mapped[int] = mapped_column(SmallInteger, default=1)
    result: Mapped[str | None] = mapped_column(String(4))  # easy | hard
    done_on: Mapped[dt.date | None]


class MockInterviewRow(UserOwned, Base):
    __tablename__ = "mock_interviews"

    date: Mapped[dt.date]
    kind: Mapped[str] = mapped_column(String(80))
    score: Mapped[int] = mapped_column(SmallInteger)
    notes: Mapped[str] = mapped_column(Text, default="")
