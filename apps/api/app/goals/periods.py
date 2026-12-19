"""Goal periods: a month, an ISO week (Monday to Sunday) or a single day."""

import calendar
from datetime import date, timedelta
from typing import Literal

Period = Literal["month", "week", "day"]

# The level directly above each period (a weekly goal's parent is monthly).
PARENT_PERIOD: dict[Period, Period | None] = {"month": None, "week": "month", "day": "week"}


def period_start(period: Period, day: date) -> date:
    """The first day of the period that contains `day`."""
    if period == "month":
        return day.replace(day=1)
    if period == "week":
        return day - timedelta(days=day.weekday())
    return day


def period_end(period: Period, start: date) -> date:
    if period == "month":
        return start.replace(day=calendar.monthrange(start.year, start.month)[1])
    if period == "week":
        return start + timedelta(days=6)
    return start


def overlaps(a_start: date, a_end: date, b_start: date, b_end: date) -> bool:
    return a_start <= b_end and b_start <= a_end


def days(start: date, end: date) -> list[date]:
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]


def month_weeks(month_start: date) -> list[tuple[date, date]]:
    """SPEC 3.4: week 1 = days 1-7, week 2 = 8-14, week 3 = 15-21, week 4 = 22 to month end."""
    end = period_end("month", month_start)
    starts = [month_start.replace(day=d) for d in (1, 8, 15, 22)]
    ends = [s + timedelta(days=6) for s in starts[:3]] + [end]
    return list(zip(starts, ends, strict=True))
