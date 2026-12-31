"""Manifestation (SPEC 3.18): free-written manifestations and the 3-6-9 practice."""

from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import invalid, not_found
from app.habits.service import auto_tick
from app.manifest.models import ManifestationRow, ManifestDayRow
from app.manifest.schemas import (
    GOALS,
    DayDot,
    Manifestation,
    ManifestationCreate,
    ManifestationUpdate,
    ManifestDay,
    ManifestDayWrite,
    ManifestOverview,
)

MAX_ENTRIES = 500
RECENT_DAYS = 14
STREAK_LOOKBACK = 400
PARTS = tuple(GOALS)
ORDER = (ManifestationRow.position, ManifestationRow.created_at.desc(), ManifestationRow.id)


def written(lines: list[str] | None) -> int:
    return sum(1 for line in lines or [] if line.strip())


def day_written(row: ManifestDayRow | None) -> int:
    if row is None:
        return 0
    return sum(min(written(getattr(row, part)), goal) for part, goal in GOALS.items())


def is_complete(row: ManifestDayRow | None) -> bool:
    return row is not None and all(written(getattr(row, p)) >= g for p, g in GOALS.items())


def streaks(complete: set[date], today: date) -> tuple[int, int]:
    """(current, best). Today still open doesn't break the current streak."""
    current = 0
    day = today if today in complete else today - timedelta(days=1)
    while day in complete:
        current += 1
        day -= timedelta(days=1)
    best = run = 0
    for d in sorted(complete):
        run = run + 1 if d - timedelta(days=1) in complete else 1
        best = max(best, run)
    return current, best


def _trim(lines: list[str]) -> list[str]:
    """Keep places, drop trailing empty lines."""
    out = list(lines)
    while out and not out[-1]:
        out.pop()
    return out


class ManifestService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today

    # ---------- 3-6-9 ----------

    async def _day_row(self, day: date) -> ManifestDayRow | None:
        row: ManifestDayRow | None = await self.session.scalar(
            select(ManifestDayRow).where(
                ManifestDayRow.user_id == self.user_id, ManifestDayRow.day == day
            )
        )
        return row

    def _view(self, day: date, row: ManifestDayRow | None) -> ManifestDay:
        return ManifestDay(
            date=day,
            affirmation=row.affirmation if row else "",
            morning=list(row.morning) if row else [],
            afternoon=list(row.afternoon) if row else [],
            evening=list(row.evening) if row else [],
            written=day_written(row),
            complete=is_complete(row),
            editable=day == self.today,
        )

    async def day(self, day: date) -> ManifestDay:
        return self._view(day, await self._day_row(day))

    async def write(self, day: date, data: ManifestDayWrite) -> ManifestDay:
        if day != self.today:
            raise invalid("Only today's 3-6-9 can be written")
        values: dict[str, Any] = {}
        if data.affirmation is not None:
            values["affirmation"] = data.affirmation
        for part in PARTS:
            lines = getattr(data, part)
            if lines is not None:
                values[part] = _trim(lines)
        if values:
            stmt = insert(ManifestDayRow).values(user_id=self.user_id, day=day, **values)
            await self.session.execute(
                stmt.on_conflict_do_update(constraint="manifest_day_once", set_=values)
            )
        row = await self._day_row(day)
        if values:
            await auto_tick(self.session, self.user_id, "manifest", day, done=is_complete(row))
        return self._view(day, row)

    async def overview(self) -> ManifestOverview:
        since = self.today - timedelta(days=STREAK_LOOKBACK)
        rows = (
            await self.session.scalars(
                select(ManifestDayRow).where(
                    ManifestDayRow.user_id == self.user_id,
                    ManifestDayRow.day >= since,
                    ManifestDayRow.day <= self.today,
                )
            )
        ).all()
        by_day = {r.day: r for r in rows}
        current, best = streaks({r.day for r in rows if is_complete(r)}, self.today)
        start = self.today - timedelta(days=RECENT_DAYS - 1)
        recent = [
            DayDot(date=d, written=day_written(by_day.get(d)))
            for d in (start + timedelta(days=i) for i in range(RECENT_DAYS))
        ]
        return ManifestOverview(
            today=self._view(self.today, by_day.get(self.today)),
            streak=current,
            best_streak=best,
            recent=recent,
        )

    # ---------- manifestations ----------

    async def entries(self) -> list[Manifestation]:
        rows = await self.session.scalars(
            select(ManifestationRow)
            .where(ManifestationRow.user_id == self.user_id)
            .order_by(*ORDER)
            .limit(MAX_ENTRIES)
        )
        return [Manifestation.model_validate(r, from_attributes=True) for r in rows]

    async def create(self, data: ManifestationCreate) -> Manifestation:
        row = ManifestationRow(user_id=self.user_id, body=data.body)
        self.session.add(row)
        await self.session.flush()
        await self.session.refresh(row)
        return Manifestation.model_validate(row, from_attributes=True)

    async def reorder(self, ids: list[UUID]) -> list[Manifestation]:
        """The given ids first, in that order; any others keep their order after them."""
        rows = await self.session.scalars(
            select(ManifestationRow)
            .where(ManifestationRow.user_id == self.user_id)
            .order_by(*ORDER)
        )
        rank = {entry_id: i for i, entry_id in enumerate(ids)}
        for i, row in enumerate(sorted(rows, key=lambda r: rank.get(r.id, len(rank)))):
            row.position = i
        await self.session.flush()
        return await self.entries()

    async def _entry(self, entry_id: UUID) -> ManifestationRow:
        row = await self.session.scalar(
            select(ManifestationRow).where(
                ManifestationRow.id == entry_id, ManifestationRow.user_id == self.user_id
            )
        )
        if row is None:
            raise not_found("Manifestation")
        return row

    async def update(self, entry_id: UUID, data: ManifestationUpdate) -> Manifestation:
        row = await self._entry(entry_id)
        if data.body is not None:
            row.body = data.body
        if data.manifested is not None and data.manifested != (row.manifested_at is not None):
            row.manifested_at = datetime.now(UTC) if data.manifested else None
        await self.session.flush()
        await self.session.refresh(row)
        return Manifestation.model_validate(row, from_attributes=True)

    async def delete(self, entry_id: UUID) -> None:
        await self.session.delete(await self._entry(entry_id))
