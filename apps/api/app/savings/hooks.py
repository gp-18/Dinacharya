"""Savings elsewhere: the Saturday-night nudge when the week's box isn't ticked (SPEC 3.16, 9)."""

from datetime import datetime, time

from app.reminders.registry import Due, Tick, reminder_source
from app.savings.schemas import SavingsChallenge
from app.savings.service import SavingsService

SATURDAY = 6  # ISO weekday
REMIND_AT = time(20, 0)


def nudge(c: SavingsChallenge) -> str:
    if c.weeks_owed == 1:
        week = next(w for w in c.weeks if w.saved_on is None)
        return f"Put ₹{week.amount:,} aside tonight and tick week {week.week}."
    return f"{c.weeks_owed} weeks to catch up: ₹{c.owed_amount:,} in all."


@reminder_source
async def savings_saturday(tick: Tick) -> list[Due]:
    today = tick.hi.astimezone(tick.tz).date()
    at = datetime.combine(today, REMIND_AT, tick.tz)
    if today.isoweekday() != SATURDAY or not tick.lo < at <= tick.hi:
        return []
    c = await SavingsService(tick.session, tick.user_id, today).current()
    if c is None or c.current_week is None or c.weeks_owed == 0:
        return []
    return [
        Due(
            source="savings",
            source_id=tick.user_id,
            occurrence=at,
            offset=0,
            title=f"Savings · week {c.current_week}",
            body=nudge(c),
            url="/savings",
        )
    ]
