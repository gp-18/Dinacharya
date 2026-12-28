"""Ctrl/Cmd+K search sources. Each area registers one; the router asks them all (OCP)."""

import datetime as dt
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.schemas import Schema

HitKind = Literal["todo", "goal", "inbox", "note", "entry", "person", "manifest"]
PER_KIND = 8


class SearchHit(Schema):
    kind: HitKind
    id: UUID
    title: str
    date: dt.date | None = None
    snippet: str | None = None


@dataclass(frozen=True)
class Query:
    session: AsyncSession
    user_id: UUID
    text: str

    @property
    def like(self) -> str:
        escaped = self.text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        return f"%{escaped}%"


Source = Callable[[Query], Awaitable[list[SearchHit]]]
SOURCES: list[Source] = []


def search_source(fn: Source) -> Source:
    SOURCES.append(fn)
    return fn
