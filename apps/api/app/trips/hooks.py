"""Trips on Today's Coming up."""

from datetime import date
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.today.coming import coming_source
from app.today.schemas import ComingItem
from app.trips.models import TripRow


@coming_source
async def coming(
    session: AsyncSession, user_id: UUID, today: date, until: date
) -> list[ComingItem]:
    rows = await session.scalars(
        select(TripRow).where(
            TripRow.user_id == user_id, TripRow.start_date >= today, TripRow.start_date <= until
        )
    )
    return [
        ComingItem(
            title=t.title,
            date=t.start_date,
            meta="Trip starts" if not t.end_date else f"Until {t.end_date:%d %b}",
            kind="trip",
            href="/plans",
        )
        for t in rows
    ]
