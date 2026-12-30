"""Goal periods: a month, a week (Sunday to Saturday) or a single day (SPEC 3.4).

A month plans whole weeks: the ones with most of their days in it, so 4 or 5 of them. Every
day is therefore in exactly one month's plan: 1 and 2 January 2027 belong to December's
last week, 31 January to February's first. A monthly goal is still stored under the 1st.
"""

from collections.abc import Sequence
from datetime import date, timedelta
from typing import Literal

Period = Literal["month", "week", "day"]

# The level directly above each period (a weekly goal's parent is monthly).
PARENT_PERIOD: dict[Period, Period | None] = {"month": None, "week": "month", "day": "week"}


def week_start(day: date) -> date:
    """The Sunday on or before `day`."""
    return day - timedelta(days=day.isoweekday() % 7)


def plan_month(day: date) -> date:
    """The 1st of the month whose plan holds `day`: the month its week's Wednesday is in."""
    return (week_start(day) + timedelta(days=3)).replace(day=1)


def next_month(month: date) -> date:
    return (month.replace(day=28) + timedelta(days=4)).replace(day=1)


def month_weeks(month: date) -> list[tuple[date, date]]:
    """The month's weeks, as (Sunday, Saturday)."""
    month = month.replace(day=1)
    start = week_start(month)
    if plan_month(start) != month:
        start += timedelta(days=7)
    weeks = []
    while plan_month(start) == month:
        weeks.append((start, start + timedelta(days=6)))
        start += timedelta(days=7)
    return weeks


def period_start(period: Period, day: date) -> date:
    """What a period is stored under: the month's 1st, the week's Sunday or the day itself."""
    if period == "month":
        return day.replace(day=1)
    return week_start(day) if period == "week" else day


def span(period: Period, start: date) -> tuple[date, date]:
    """The first and last day the period plans."""
    if period == "month":
        weeks = month_weeks(start)
        return weeks[0][0], weeks[-1][1]
    return start, start + timedelta(days=6 if period == "week" else 0)


def next_period(period: Period, start: date) -> date:
    return next_month(start) if period == "month" else span(period, start)[1] + timedelta(days=1)


def overlaps(a: tuple[date, date], b: tuple[date, date]) -> bool:
    return a[0] <= b[1] and b[0] <= a[1]


def days(start: date, end: date) -> list[date]:
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]


def weekday_dates(start: date, weekdays: Sequence[int]) -> set[date]:
    """The days of the week starting `start` that fall on ISO weekdays (1 = Monday)."""
    return {d for d in days(start, start + timedelta(days=6)) if d.isoweekday() in weekdays}
