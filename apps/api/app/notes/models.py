"""Notes (SPEC 3.11, 6): a page tree with TipTap JSON content and full-text search."""

import datetime as dt
from typing import Any
from uuid import UUID

from sqlalchemy import (
    Boolean,
    Computed,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned

EMPTY_DOC: dict[str, Any] = {"type": "doc", "content": [{"type": "paragraph"}]}


class PageRow(UserOwned, Base):
    __tablename__ = "pages"
    __table_args__ = (Index("pages_search", "search", postgresql_using="gin"),)

    parent_id: Mapped[UUID | None] = mapped_column(ForeignKey("pages.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(200), default="")
    icon: Mapped[str | None] = mapped_column(String(16))
    content: Mapped[dict[str, Any]] = mapped_column(JSONB, default=lambda: dict(EMPTY_DOC))
    text: Mapped[str] = mapped_column(Text, default="")  # plain text of the content, for search
    search: Mapped[Any] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(text, ''))",
            persisted=True,
        ),
    )
    tags: Mapped[list[str]] = mapped_column(ARRAY(String(40)), default=list)
    favourite: Mapped[bool] = mapped_column(Boolean, default=False)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    trashed_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)


class PageVersionRow(UserOwned, Base):
    __tablename__ = "page_versions"

    page_id: Mapped[UUID] = mapped_column(ForeignKey("pages.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200), default="")
    content: Mapped[dict[str, Any]] = mapped_column(JSONB)
    saved_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class PageLinkRow(UserOwned, Base):
    """An @-link from a page to a page, to-do, goal or person; rebuilt on every save."""

    __tablename__ = "page_links"

    from_page_id: Mapped[UUID] = mapped_column(
        ForeignKey("pages.id", ondelete="CASCADE"), index=True
    )
    to_type: Mapped[str] = mapped_column(String(6))
    to_id: Mapped[UUID] = mapped_column(index=True)
