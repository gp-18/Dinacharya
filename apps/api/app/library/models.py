"""Library (SPEC 3.13): books, pages read, learning log."""

import datetime as dt
from uuid import UUID

from sqlalchemy import ForeignKey, SmallInteger, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class BookRow(UserOwned, Base):
    __tablename__ = "books"

    title: Mapped[str] = mapped_column(String(200))
    author: Mapped[str] = mapped_column(String(120), default="")
    total_pages: Mapped[int] = mapped_column(SmallInteger)
    current_page: Mapped[int] = mapped_column(SmallInteger, default=0)
    chapter: Mapped[str] = mapped_column(String(120), default="")
    status: Mapped[str] = mapped_column(String(7), default="next")  # reading | next | done
    color: Mapped[str] = mapped_column(String(10), default="violet")
    started_on: Mapped[dt.date | None]
    finished_on: Mapped[dt.date | None]
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)


class ReadingLogRow(UserOwned, Base):
    __tablename__ = "reading_logs"
    __table_args__ = (UniqueConstraint("book_id", "log_date", name="reading_log_once"),)

    book_id: Mapped[UUID] = mapped_column(ForeignKey("books.id", ondelete="CASCADE"))
    log_date: Mapped[dt.date]
    pages: Mapped[int] = mapped_column(SmallInteger)


class LearningTopicRow(UserOwned, Base):
    __tablename__ = "learning_topics"
    __table_args__ = (UniqueConstraint("user_id", "name", name="learning_topic_once"),)

    name: Mapped[str] = mapped_column(String(40))
    color: Mapped[str] = mapped_column(String(10), default="blue")


class LearningLogRow(UserOwned, Base):
    __tablename__ = "learning_logs"

    topic_id: Mapped[UUID] = mapped_column(ForeignKey("learning_topics.id", ondelete="CASCADE"))
    log_date: Mapped[dt.date]
    minutes: Mapped[int] = mapped_column(SmallInteger)
    title: Mapped[str] = mapped_column(String(160))
    note: Mapped[str] = mapped_column(Text, default="")
