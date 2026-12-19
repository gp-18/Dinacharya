"""Needs attention (SPEC 3.1): each area that has something to flag registers a source.

Bills, birthdays, plants, reading, revisions, reviews and people join as their
phases are built; Today never needs to know about them.
"""

from collections.abc import Awaitable, Callable
from datetime import date
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.today.schemas import AttentionItem

AttentionSource = Callable[[AsyncSession, UUID, date], Awaitable[list[AttentionItem]]]

SOURCES: list[AttentionSource] = []


def attention_source(source: AttentionSource) -> AttentionSource:
    """Decorator: register a function that returns items for Needs attention."""
    SOURCES.append(source)
    return source


async def collect(session: AsyncSession, user_id: UUID, today: date) -> list[AttentionItem]:
    items: list[AttentionItem] = []
    for source in SOURCES:
        items.extend(await source(session, user_id, today))
    return items
