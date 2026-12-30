"""The morning brief (SPEC 9): one message at my wake-up time with the day at a glance:
weather, to-dos, anything not to miss twice, the first timed thing and the habits due."""

from datetime import date, datetime, time

from sqlalchemy import select

from app.calendar.sources import collect as calendar_items
from app.habits.models import HabitRow, HabitSkipRow
from app.habits.service import rule_of
from app.reminders.registry import Due, Tick, reminder_source
from app.today.weather import todays_weather
from app.todos.models import TodoRow
from app.todos.service import planned_work


def wake_time(targets: dict[str, object]) -> time:
    try:
        return time.fromisoformat(str(targets.get("wake_time") or "07:00"))
    except ValueError:
        return time(7, 0)


def _clock(t: time) -> str:
    return f"{t.hour % 12 or 12}:{t.minute:02d} {'am' if t.hour < 12 else 'pm'}"


async def _weather_line(tick: Tick, day: date) -> str | None:
    if tick.weather is None:
        return None
    p = tick.profile
    w = await todays_weather(tick.weather, tick.redis, p.lat, p.lng, p.timezone, day)
    return f"{w.label}, {w.now_c}° now (low {w.min_c}°, high {w.max_c}°) in {p.city}" if w else None


async def _todo_line(tick: Tick, day: date) -> str:
    titles = (
        await tick.session.scalars(
            select(TodoRow.title)
            .where(
                TodoRow.user_id == tick.user_id,
                TodoRow.date == day,
                TodoRow.done_at.is_(None),
                TodoRow.dismissed_at.is_(None),
            )
            .order_by(TodoRow.pinned.desc(), TodoRow.time.asc().nulls_last(), TodoRow.title)
        )
    ).all()
    offered = len(await planned_work(tick.session, tick.user_id, day, day, day))
    if not titles:
        if offered:
            return f"Nothing picked yet: {offered} from your goals to choose from."
        return "Nothing planned yet: open Today to plan your day."
    more = "…" if len(titles) > 3 else ""
    line = f"{len(titles)} to-do{'s' if len(titles) != 1 else ''}: {', '.join(titles[:3])}{more}"
    return f"{line} · {offered} more from your goals" if offered else line


async def _dont_miss_line(tick: Tick, day: date) -> str | None:
    """Yesterday's missed goal to-dos are offered again today, smaller (Don't miss twice)."""
    offered = await planned_work(tick.session, tick.user_id, day, day, day)
    titles = (
        await tick.session.scalars(
            select(TodoRow.title).where(
                TodoRow.user_id == tick.user_id,
                TodoRow.date == day,
                TodoRow.smaller_version_of.is_not(None),
                TodoRow.done_at.is_(None),
                TodoRow.dismissed_at.is_(None),
            )
        )
    ).all()
    names = [*titles, *(w.title for w in offered if w.kind == "missed")]
    return f"Don't miss twice: {', '.join(names[:2])}" if names else None


async def _first_line(tick: Tick, day: date) -> str | None:
    timed = [i for i in await calendar_items(tick.session, tick.user_id, day, day) if i.time]
    first = min(timed, key=lambda i: i.time or time.max, default=None)
    return f"First up: {first.title} at {_clock(first.time)}" if first and first.time else None


async def _habit_line(tick: Tick, day: date) -> str | None:
    rows = (
        await tick.session.scalars(
            select(HabitRow).where(HabitRow.user_id == tick.user_id, HabitRow.archived.is_(False))
        )
    ).all()
    skipped = set(
        (
            await tick.session.scalars(
                select(HabitSkipRow.habit_id).where(
                    HabitSkipRow.user_id == tick.user_id, HabitSkipRow.day == day
                )
            )
        ).all()
    )
    due = [
        r.name
        for r in rows
        if r.frequency != "weekly_count" and rule_of(r).scheduled(day) and r.id not in skipped
    ]
    if not due:
        return None
    return f"{len(due)} habit{'s' if len(due) != 1 else ''}: {', '.join(due[:4])}" + (
        "…" if len(due) > 4 else ""
    )


@reminder_source
async def morning_brief(tick: Tick) -> list[Due]:
    tz = tick.tz
    day = tick.hi.astimezone(tz).date()
    at = datetime.combine(day, wake_time(tick.profile.targets), tz)
    if not tick.lo < at <= tick.hi:
        return []
    lines = [
        await _weather_line(tick, day),
        await _todo_line(tick, day),
        await _dont_miss_line(tick, day),
        await _first_line(tick, day),
        await _habit_line(tick, day),
    ]
    name = tick.profile.display_name.strip()
    return [
        Due(
            source="digest",
            source_id=tick.user_id,
            occurrence=at,
            offset=0,
            title=f"Good morning, {name}" if name else "Good morning",
            body="\n".join(line for line in lines if line),
            url="/today",
            snoozable=False,
        )
    ]
