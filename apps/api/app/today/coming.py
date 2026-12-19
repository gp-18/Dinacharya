"""Coming up on Today (SPEC 3.1): the next two weeks of events, trips and bills.
Each area registers a source, like Needs attention."""

from collections.abc import Awaitable, Callable
from datetime import date
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.today.schemas import ComingItem

ComingSource = Callable[[AsyncSession, UUID, date, date], Awaitable[list[ComingItem]]]
SOURCES: list[ComingSource] = []
HORIZON_DAYS = 14


def coming_source(source: ComingSource) -> ComingSource:
    SOURCES.append(source)
    return source


async def collect(
    session: AsyncSession, user_id: UUID, today: date, until: date
) -> list[ComingItem]:
    items = [i for source in SOURCES for i in await source(session, user_id, today, until)]
    items.sort(key=lambda i: (i.date, i.title))
    return items
