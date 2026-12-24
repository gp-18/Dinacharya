"""Built-in reminder sources: timed to-dos (SPEC 9). The morning brief is in brief.py."""

from datetime import datetime, timedelta

from sqlalchemy import select

import app.reminders.brief  # registers the morning brief
import app.reminders.evening  # registers the evening nudge (the bedtime reminder)
import app.reminders.nudges  # registers the planning nudges
import app.reminders.snooze  # noqa: F401  (registers snoozed reminders)
from app.reminders.registry import Due, Tick, reminder_source
from app.todos.models import TodoRow

TODO_LEAD_MIN = 10  # a timed to-do pings 10 minutes before


@reminder_source
async def timed_todos(tick: Tick) -> list[Due]:
    tz = tick.tz
    days = {
        tick.lo.astimezone(tz).date(),
        (tick.hi + timedelta(minutes=TODO_LEAD_MIN)).astimezone(tz).date(),
    }
    rows = await tick.session.scalars(
        select(TodoRow).where(
            TodoRow.user_id == tick.user_id,
            TodoRow.date.in_(days),
            TodoRow.time.is_not(None),
            TodoRow.done_at.is_(None),
            TodoRow.dismissed_at.is_(None),
        )
    )
    return [
        Due(
            source="todo",
            source_id=t.id,
            occurrence=datetime.combine(t.date, t.time, tz),  # type: ignore[arg-type]
            offset=TODO_LEAD_MIN,
            title=t.title,
            body=f"At {t.time:%H:%M}",
            url="/today",
        )
        for t in rows
    ]
