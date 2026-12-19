import datetime as dt
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import Field, field_validator

from app.core.schemas import Schema

LinkKind = Literal["page", "todo", "goal", "person"]
Tag = Annotated[str, Field(min_length=1, max_length=40)]
MAX_CONTENT_BYTES = 2_000_000


def _check_doc(value: dict[str, Any] | None) -> dict[str, Any] | None:
    if value is None:
        return None
    if value.get("type") != "doc" or not isinstance(value.get("content", []), list):
        raise ValueError("Content must be a TipTap document")
    if len(str(value)) > MAX_CONTENT_BYTES:
        raise ValueError("This page is too large (2 MB); split it into smaller pages")
    return value


class PageCreate(Schema):
    title: str = Field(default="", max_length=200)
    parent_id: UUID | None = None
    icon: str | None = Field(default=None, max_length=16)
    template: Literal["meeting", "study", "trip", "reading"] | None = None
    content: dict[str, Any] | None = None

    _doc = field_validator("content")(_check_doc)


class PageUpdate(Schema):
    title: str | None = Field(default=None, max_length=200)
    icon: str | None = Field(default=None, max_length=16)
    content: dict[str, Any] | None = None
    tags: list[Tag] | None = Field(default=None, max_length=20)
    favourite: bool | None = None
    archived: bool | None = None

    _doc = field_validator("content")(_check_doc)


class PageMove(Schema):
    parent_id: UUID | None = Field(description="New parent, or null for the top level")
    index: int = Field(ge=0, le=10_000, description="Position among the new siblings")


class PageNode(Schema):
    """A row in the sidebar tree."""

    id: UUID
    parent_id: UUID | None
    title: str
    icon: str | None
    favourite: bool
    archived: bool
    trashed: bool
    sort_order: int
    updated_at: dt.datetime


class Crumb(Schema):
    id: UUID
    title: str


class Backlink(Schema):
    id: UUID
    title: str
    breadcrumb: str = Field(
        description='Where the linking page sits, e.g. "Interview prep · System design"'
    )


class Page(Schema):
    id: UUID
    parent_id: UUID | None
    title: str
    icon: str | None
    content: dict[str, Any]
    tags: list[str]
    favourite: bool
    archived: bool
    trashed: bool
    updated_at: dt.datetime
    breadcrumbs: list[Crumb]
    backlinks: list[Backlink]


class Version(Schema):
    id: UUID
    title: str
    saved_at: dt.datetime


class NoteHit(Schema):
    id: UUID
    title: str
    snippet: str = Field(description="Matching text with the terms wrapped in [[ ]]")


class Mention(Schema):
    kind: LinkKind
    id: UUID
    label: str
    meta: str


class TemplateInfo(Schema):
    key: Literal["meeting", "study", "trip", "reading"]
    name: str


class ImportSummary(Schema):
    pages: int
    images: int
    skipped_images: int
    root_id: UUID | None
