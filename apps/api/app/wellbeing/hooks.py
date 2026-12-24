"""Health elsewhere: water reminders, and water on Progress."""

from datetime import datetime, time

from sqlalchemy import func, select

from app.profiles.models import ProfileRow
from app.profiles.schemas import Targets
from app.progress.maths import percent
from app.progress.registry import Window, area_source
from app.progress.schemas import AreaRow
from app.reminders.registry import Due, Tick, reminder_source
from app.wellbeing.models import DailyLogRow

WATER_TIMES = (time(11, 0), time(14, 0), time(17, 0), time(20, 0))
WAKING_HOURS = (8, 22)


def water_expected(target: int, at: time) -> int:
    """Glasses that should be done by `at`, spread evenly over waking hours."""
    start, end = WAKING_HOURS
    share = min(max((at.hour + at.minute / 60 - start) / (end - start), 0), 1)
    return int(target * share)


@reminder_source
async def health_reminders(tick: Tick) -> list[Due]:
    targets = Targets.model_validate(tick.profile.targets or {})
    today = tick.hi.astimezone(tick.tz).date()
    out: list[Due] = []  # the bedtime reminder is the evening nudge (reminders/evening.py)
    if targets.water:
        for at in WATER_TIMES:
            due = Due(
                "water",
                tick.user_id,
                datetime.combine(today, at, tick.tz),
                0,
                "Water",
                "",
                "/health",
            )
            if not tick.fires(due):
                continue
            water = await tick.session.scalar(
                select(DailyLogRow.water).where(
                    DailyLogRow.user_id == tick.user_id, DailyLogRow.log_date == today
                )
            )
            expected = water_expected(targets.water, at)
            if (water or 0) < expected:
                body = f"{water or 0} of {targets.water} glasses so far. Have one now."
                out.append(Due("water", tick.user_id, due.occurrence, 0, "Water", body, "/health"))
    return out


@area_source
async def water_area(w: Window) -> list[AreaRow]:
    targets_json = await w.session.scalar(
        select(ProfileRow.targets).where(ProfileRow.user_id == w.user_id)
    )
    target = Targets.model_validate(targets_json or {}).water
    total = await w.session.scalar(
        select(func.coalesce(func.sum(DailyLogRow.water), 0)).where(
            DailyLogRow.user_id == w.user_id,
            DailyLogRow.log_date >= w.start,
            DailyLogRow.log_date <= w.end,
        )
    )
    if not target or not total:
        return []
    days = (w.end - w.start).days + 1
    planned = target * days
    return [
        AreaRow(
            key="water",
            label="Water",
            unit="glasses",
            done=total,
            planned=planned,
            percent=percent(total, planned),
        )
    ]
