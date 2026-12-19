"""Pure planned-vs-achieved maths (SPEC 3.5, 7): buckets, minute overlaps, statuses."""

import calendar
from datetime import date, time, timedelta
from decimal import Decimal

from app.goals.periods import month_weeks, period_end, period_start
from app.progress.schemas import CommitmentStatus, Period

DAY_HOURS = (6, 23)  # the day chart's default hours; widened to fit what happened


def window(period: Period, anchor: date) -> tuple[date, date]:
    start = period_start(period, anchor)
    return start, period_end(period, start)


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


def minutes_of(t: time) -> int:
    return t.hour * 60 + t.minute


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
    return [(f"Week {i + 1}", s, e) for i, (s, e) in enumerate(month_weeks(start))]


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
