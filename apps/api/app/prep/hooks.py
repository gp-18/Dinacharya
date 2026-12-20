"""Prep elsewhere: revisions in Needs attention and on the calendar, DSA on Progress."""

from datetime import date
from uuid import UUID

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.calendar.schemas import CalendarItem
from app.calendar.sources import calendar_source
from app.prep.models import PrepItemRow, PrepReviewRow
from app.profiles.models import ProfileRow
from app.profiles.schemas import Targets
from app.progress.registry import Window, stat_source
from app.progress.schemas import Stat
from app.today.attention import attention_source
from app.today.schemas import AttentionItem


def _open_reviews(user_id: UUID) -> tuple[ColumnElement[bool], ...]:
    return (
        PrepReviewRow.user_id == user_id,
        PrepReviewRow.done_on.is_(None),
    )


@attention_source
async def revisions_due(session: AsyncSession, user_id: UUID, today: date) -> list[AttentionItem]:
    n = await session.scalar(
        select(func.count()).where(*_open_reviews(user_id), PrepReviewRow.due_on <= today)
    )
    if not n:
        return []
    return [
        AttentionItem(
            title=f"{n} revision{'s' if n != 1 else ''} due",
            meta="Solved problems coming back today",
            area="Prep",
            href="/prep",
            tone="blue",
        )
    ]


@calendar_source
async def revisions(
    session: AsyncSession, user_id: UUID, start: date, end: date
) -> list[CalendarItem]:
    rows = await session.execute(
        select(PrepReviewRow.id, PrepReviewRow.due_on, PrepItemRow.title)
        .join(PrepItemRow, PrepItemRow.id == PrepReviewRow.item_id)
        .where(*_open_reviews(user_id), PrepReviewRow.due_on >= start, PrepReviewRow.due_on <= end)
    )
    return [
        CalendarItem(kind="prep", ref_id=rid, title=f"Revise: {title}", date=due, href="/prep")
        for rid, due, title in rows
    ]


@stat_source
async def dsa_solved(w: Window) -> list[Stat]:
    solved = await w.session.scalar(
        select(func.count()).where(
            PrepItemRow.user_id == w.user_id,
            PrepItemRow.track == "dsa",
            PrepItemRow.solved_on >= w.start,
            PrepItemRow.solved_on <= w.end,
        )
    )
    targets_json = await w.session.scalar(
        select(ProfileRow.targets).where(ProfileRow.user_id == w.user_id)
    )
    per_day = Targets.model_validate(targets_json or {}).dsa_per_day
    planned = per_day * ((w.end - w.start).days + 1)
    if not solved and not planned:
        return []
    return [Stat(key="prep", label="Prep", value=f"{solved or 0} / {planned}", meta="DSA problems")]
