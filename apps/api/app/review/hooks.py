"""The year in review push: 8:30 pm on 31 December (after the month in money at 8)."""

from datetime import datetime, time
from uuid import uuid5

from app.reminders.registry import Due, Tick, reminder_source
from app.review.service import year_review

AT = time(20, 30)


def plural(n: int, word: str) -> str:
    return f"{n:,} {word}" + ("" if n == 1 else "s")


def hours(minutes: int) -> str:
    return f"{minutes // 60:,} h" if minutes >= 60 else f"{minutes} m"


@reminder_source
async def year_in_review(tick: Tick) -> list[Due]:
    day = tick.hi.astimezone(tick.tz).date()
    if (day.month, day.day) != (12, 31):
        return []
    at = datetime.combine(day, AT, tick.tz)
    if not tick.lo < at <= tick.hi:
        return []
    r = await year_review(tick.session, tick.user_id, day.year, day, tick.tz)
    parts = [
        f"{hours(r.focus_minutes)} of focus" if r.focus_minutes else "",
        f"{plural(r.todos_done, 'to-do')} done" if r.todos_done else "",
        plural(r.habit_checkins, "habit check-in") if r.habit_checkins else "",
        f"{plural(len(r.manifested), 'manifestation')} came true" if r.manifested else "",
    ]
    lines = [p for p in parts if p]
    if not lines:
        return []
    return [
        Due(
            source="year",
            source_id=uuid5(tick.user_id, f"year:{day.year}"),
            occurrence=at,
            offset=0,
            title=f"Your {day.year} in Dinacharya",
            body=" · ".join(lines),
            url="/review",
            snoozable=False,
        )
    ]
