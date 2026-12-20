"""Family elsewhere: plants and people to call in Needs attention, watering on the calendar."""

from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.calendar.schemas import CalendarItem
from app.calendar.sources import calendar_source
from app.family import rules
from app.family.models import PlantRow
from app.people.models import PersonRow
from app.today.attention import attention_source
from app.today.schemas import AttentionItem

MAX_ITEMS = 3


def _late(days: int) -> str:
    return "Today" if days == 0 else f"{-days} day{'s' if days != -1 else ''} late"


@attention_source
async def plants_due(session: AsyncSession, user_id: UUID, today: date) -> list[AttentionItem]:
    rows = (await session.scalars(select(PlantRow).where(PlantRow.user_id == user_id))).all()
    due = sorted(
        (rules.days_until(rules.due(r.last_watered_on, r.every_days, today), today), r.name)
        for r in rows
    )
    return [
        AttentionItem(
            title=f"Water the {name}",
            meta=_late(days),
            area="Family",
            href="/family#plants",
            tone="green" if days == 0 else "amber",
        )
        for days, name in due
        if days <= 0
    ][:MAX_ITEMS]


@attention_source
async def keep_in_touch(session: AsyncSession, user_id: UUID, today: date) -> list[AttentionItem]:
    rows = (
        await session.scalars(
            select(PersonRow).where(
                PersonRow.user_id == user_id, PersonRow.keep_every_days.is_not(None)
            )
        )
    ).all()
    out = []
    for r in rows:
        assert r.keep_every_days is not None  # noqa: S101  (filtered above)
        days = rules.days_until(rules.due(r.last_contact_on, r.keep_every_days, today), today)
        if days < 0 or (days == 0 and r.last_contact_on is not None):
            out.append((days, r.name))
    out.sort()
    return [
        AttentionItem(
            title=f"Call {name}",
            meta="Due today" if days == 0 else f"Overdue by {-days} day{'s' if days != -1 else ''}",
            area="Family",
            href="/family#keep-in-touch",
            tone="violet",
        )
        for days, name in out[:MAX_ITEMS]
    ]


@calendar_source
async def watering(
    session: AsyncSession, user_id: UUID, start: date, end: date
) -> list[CalendarItem]:
    """Each plant's next watering and the repeats after it, within the range."""
    rows = (await session.scalars(select(PlantRow).where(PlantRow.user_id == user_id))).all()
    items: list[CalendarItem] = []
    for r in rows:
        day = rules.due(r.last_watered_on, r.every_days, start)
        while day <= end:
            if day >= start:
                items.append(
                    CalendarItem(
                        kind="plant",
                        ref_id=r.id,
                        title=f"Water: {r.name}",
                        date=day,
                        href="/family#plants",
                    )
                )
            day += timedelta(days=r.every_days)
    return items
