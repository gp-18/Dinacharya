from collections import defaultdict
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import Owned
from app.core.errors import invalid
from app.habits.models import HabitRow
from app.routines.models import RoutineRow
from app.routines.schemas import Routine, RoutineSave

MAX_ROUTINES = 10


class RoutineService:
    def __init__(self, session: AsyncSession, user_id: UUID) -> None:
        self.session = session
        self.user_id = user_id
        self.rows = Owned(session, user_id, RoutineRow, "Routine")

    async def all(self) -> list[Routine]:
        rows = await self.rows.all(order_by=[RoutineRow.sort_order])
        members: dict[UUID | None, list[UUID]] = defaultdict(list)
        found = await self.session.execute(
            select(HabitRow.routine_id, HabitRow.id)
            .where(
                HabitRow.user_id == self.user_id,
                HabitRow.routine_id.is_not(None),
                HabitRow.archived.is_(False),
            )
            .order_by(HabitRow.routine_order, HabitRow.sort_order)
        )
        for routine_id, habit_id in found:
            members[routine_id].append(habit_id)
        return [
            Routine(id=r.id, name=r.name, remind_at=r.remind_at, habit_ids=members[r.id])
            for r in rows
        ]

    async def create(self, data: RoutineSave) -> list[Routine]:
        existing = await self.rows.all()
        if len(existing) >= MAX_ROUTINES:
            raise invalid(f"You can keep up to {MAX_ROUTINES} routines")
        row = await self.rows.add(
            name=data.name.strip(),
            remind_at=data.remind_at,
            sort_order=max((r.sort_order for r in existing), default=-1) + 1,
        )
        await self._fill(row.id, data.habit_ids)
        return await self.all()

    async def save(self, routine_id: UUID, data: RoutineSave) -> list[Routine]:
        row = await self.rows.get(routine_id)
        row.name, row.remind_at = data.name.strip(), data.remind_at
        await self._fill(row.id, data.habit_ids)
        return await self.all()

    async def delete(self, routine_id: UUID) -> list[Routine]:
        """The habits stay; they just leave the routine."""
        await self.rows.delete(routine_id)
        return await self.all()

    async def _fill(self, routine_id: UUID, habit_ids: list[UUID]) -> None:
        wanted = list(dict.fromkeys(habit_ids))
        habits = {
            h.id: h
            for h in await self.session.scalars(
                select(HabitRow).where(HabitRow.user_id == self.user_id, HabitRow.id.in_(wanted))
            )
        }
        if len(habits) != len(wanted):
            raise invalid("One of those habits doesn't exist any more")
        # Archived members aren't in the list, and stay for when they're restored.
        await self.session.execute(
            update(HabitRow)
            .where(
                HabitRow.user_id == self.user_id,
                HabitRow.routine_id == routine_id,
                HabitRow.archived.is_(False),
                HabitRow.id.not_in(wanted),
            )
            .values(routine_id=None)
        )
        for i, habit_id in enumerate(wanted):
            habits[habit_id].routine_id = routine_id
            habits[habit_id].routine_order = i
        await self.session.flush()
