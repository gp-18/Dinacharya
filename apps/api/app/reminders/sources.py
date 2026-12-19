"""Built-in reminder sources: timed to-dos and the morning digest (SPEC 9)."""

from datetime import datetime, timedelta

from sqlalchemy import select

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


@reminder_source
async def digest(tick: Tick) -> list[Due]:
    """One morning message at the profile's digest time with today's count."""
    tz = tick.tz
    day = tick.hi.astimezone(tz).date()
    at = datetime.combine(day, tick.profile.digest_time, tz)
    if not tick.lo < at <= tick.hi:
        return []
    rows = (
        await tick.session.scalars(
            select(TodoRow.title).where(
                TodoRow.user_id == tick.user_id,
                TodoRow.date == day,
                TodoRow.done_at.is_(None),
                TodoRow.dismissed_at.is_(None),
            )
        )
    ).all()
    if rows:
        body = f"{len(rows)} planned: " + ", ".join(rows[:3]) + ("…" if len(rows) > 3 else "")
    else:
        body = "Nothing planned yet. Open Today to plan your day."
    return [
        Due(
            source="digest",
            source_id=tick.user_id,
            occurrence=at,
            offset=0,
            title="Good morning",
            body=body,
            url="/today",
        )
    ]
