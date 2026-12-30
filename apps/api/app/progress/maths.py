"""Pure planned-vs-achieved maths (SPEC 3.5, 7): buckets, minute overlaps, statuses."""

import calendar
from datetime import date, timedelta
from decimal import Decimal

from app.core.weeks import week_start
from app.goals.periods import period_start, span
from app.progress.schemas import CommitmentStatus, Period

DAY_HOURS = (6, 23)  # the day chart's default hours; widened to fit what happened


def window(period: Period, anchor: date) -> tuple[date, date]:
    """The days a report covers. A month's is the calendar month, 1st to last."""
    start = period_start(period, anchor)
    if period == "month":
        return start, start.replace(day=calendar.monthrange(start.year, start.month)[1])
    return span(period, start)


def percent(done: Decimal | int, planned: Decimal | int) -> int | None:
    if not planned or planned <= 0:
        return None
    return round(Decimal(done) / Decimal(planned) * 100)


def achievement(pairs: list[tuple[Decimal, Decimal]]) -> int | None:
    """The average of done/planned (each capped at 100%) over areas with a plan."""
    shares = [min(Decimal(1), d / p) for d, p in pairs if p > 0]
    if not shares:
        return None
    return round(sum(shares, Decimal(0)) / len(shares) * 100)


def overlap_minutes(a_start: int, a_end: int, b_start: int, b_end: int) -> int:
    return max(0, min(a_end, b_end) - max(a_start, b_start))


def day_hours(busy_minutes: list[int]) -> range:
    """Hours to show on the day chart: 6 am to 11 pm, widened to cover activity."""
    lo, hi = DAY_HOURS
    for m in busy_minutes:
        lo = min(lo, m // 60)
        hi = max(hi, m // 60 + 1)
    return range(lo, min(hi, 24))


def week_buckets(start: date) -> list[tuple[str, date, date]]:
    return [
        (calendar.day_abbr[(start + timedelta(days=i)).weekday()], d, d)
        for i in range(7)
        for d in [start + timedelta(days=i)]
    ]


def month_buckets(start: date) -> list[tuple[str, date, date]]:
    """The month's weeks, cut to its own days: 1 to 2, 3 to 9, and so on for January 2027."""
    end = window("month", start)[1]
    buckets = []
    first = start
    while first <= end:
        last = min(week_start(first) + timedelta(days=6), end)
        label = str(first.day) if first == last else f"{first.day}\N{EN DASH}{last.day}"
        buckets.append((label, first, last))
        first = last + timedelta(days=1)
    return buckets


def hour_label(hour: int) -> str:
    suffix = "am" if hour < 12 else "pm"
    return f"{hour % 12 or 12} {suffix}"


def commitment_status(
    *, finished: bool, pct: int, start: date, end: date, today: date
) -> CommitmentStatus:
    """Done, not yet (hasn't started, or started with nothing done on day one),
    on track (progress within 10 points of the time gone by), or behind."""
    if finished or pct >= 100:
        return "done"
    if today < start:
        return "not_yet"
    total = (end - start).days + 1
    elapsed = min(total, (today - start).days + 1)
    expected = elapsed / total * 100
    if pct == 0 and elapsed <= 1:
        return "not_yet"
    return "on_track" if pct >= expected - 10 else "behind"
