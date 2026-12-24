"""Savings elsewhere: the Sunday-night nudge when the week's box isn't ticked (SPEC 3.16, 9)."""

from datetime import datetime, time

from app.reminders.registry import Due, Tick, reminder_source
from app.savings.schemas import SavingsChallenge
from app.savings.service import SavingsService

SUNDAY = 7  # ISO weekday
REMIND_AT = time(20, 0)


def nudge(c: SavingsChallenge) -> str:
    if c.weeks_owed == 1:
        week = next(w for w in c.weeks if w.saved_on is None)
        return f"Put ₹{week.amount:,} aside for {c.title} and tick week {week.week}."
    return f"{c.weeks_owed} weeks to catch up on {c.title}: ₹{c.owed_amount:,} in all."


@reminder_source
async def savings_sunday(tick: Tick) -> list[Due]:
    today = tick.hi.astimezone(tick.tz).date()
    at = datetime.combine(today, REMIND_AT, tick.tz)
    if today.isoweekday() != SUNDAY or not tick.lo < at <= tick.hi:
        return []
    challenges = await SavingsService(tick.session, tick.user_id, today).list()
    return [
        Due(
            source="savings",
            source_id=c.id,
            occurrence=at,
            offset=0,
            title=f"Savings · week {c.current_week}",
            body=nudge(c),
            url="/savings",
        )
        for c in challenges
        if c.current_week is not None and c.weeks_owed > 0
    ]
