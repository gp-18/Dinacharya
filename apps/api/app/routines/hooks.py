"""One reminder for a whole routine, saying what's left of it."""

from collections import defaultdict
from dataclasses import replace
from datetime import datetime
from uuid import UUID

from sqlalchemy import select

from app.habits.service import open_habits
from app.reminders.registry import Due, Tick, reminder_source
from app.routines.models import RoutineRow

NAMED = 3


def names_line(names: list[str]) -> str:
    """ "Water, Shloka, Walk and 2 more" """
    more = len(names) - NAMED
    return ", ".join(names[:NAMED]) + (f" and {more} more" if more > 0 else "")


@reminder_source
async def routine_reminders(tick: Tick) -> list[Due]:
    routines = (
        await tick.session.scalars(
            select(RoutineRow).where(
                RoutineRow.user_id == tick.user_id, RoutineRow.remind_at.is_not(None)
            )
        )
    ).all()
    out = []
    for day in sorted({tick.lo.astimezone(tick.tz).date(), tick.hi.astimezone(tick.tz).date()}):
        due = [
            Due(
                source="routine",
                source_id=r.id,
                occurrence=datetime.combine(day, r.remind_at, tick.tz),
                offset=0,
                title=f"{r.name} routine" if "routine" not in r.name.lower() else r.name,
                body="",
                url=f"/routine?id={r.id}",
            )
            for r in routines
            if r.remind_at is not None
        ]
        due = [d for d in due if tick.fires(d)]
        if not due:
            continue
        left: dict[UUID | None, list[str]] = defaultdict(list)
        for habit in await open_habits(tick.session, tick.user_id, day):
            left[habit.routine_id].append(habit.name)
        for d in due:
            if names := left[d.source_id]:
                out.append(replace(d, body=f"{len(names)} to tick: {names_line(names)}."))
    return out
