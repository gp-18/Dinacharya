"""Default goal breakdown (SPEC 3.4): a target splits into weekly and daily targets.

Pure functions, no I/O: the default split, re-spreading, and the status of each
week and day for the breakdown view.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_FLOOR, Decimal
from typing import Literal

from app.goals.periods import Period, days, month_weeks, span

CENT = Decimal("0.01")
ONE = Decimal(1)
EVERY_DAY = (0, 1, 2, 3, 4, 5, 6)

DayStatus = Literal["hit", "partly", "missed", "today", "coming", "off"]
WeekStatus = Literal["hit", "missed", "in_progress", "coming"]


@dataclass(frozen=True, slots=True)
class TargetRow:
    level: Literal["week", "day"]
    date: date
    value: Decimal


def allocate(total: Decimal, weights: list[int]) -> list[Decimal]:
    """Split `total` in proportion to `weights` so the parts add up exactly.

    Whole-number totals split into whole numbers (60 problems over 31 days gives
    1s and 2s, never 1.94); other totals split to the cent. Remainders go to the
    largest fractional shares, earliest first (largest remainder method).
    """
    if not weights or sum(weights) <= 0:
        raise ValueError("weights must be positive")
    unit = ONE if total == total.to_integral_value() else CENT
    units = int((total / unit).to_integral_value())
    whole = sum(weights)
    exact = [Decimal(units) * w / whole for w in weights]
    base = [int(x.to_integral_value(rounding=ROUND_FLOOR)) for x in exact]
    leftover = units - sum(base)
    by_remainder = sorted(range(len(weights)), key=lambda i: (-(exact[i] - base[i]), i))
    for i in by_remainder[:leftover]:
        base[i] += 1
    return [Decimal(b) * unit for b in base]


def breakdown(
    period: Period, start: date, total: Decimal, work_days: Sequence[int] = EVERY_DAY
) -> list[TargetRow]:
    """Weekly rows (monthly goals only) and one daily row per working day.

    Weeks get shares in proportion to their working days, so a week with
    fewer of them carries less. With no working days at all, every day works.
    """
    if period == "day":
        return [TargetRow("day", start, total)]
    active = set(work_days) or set(EVERY_DAY)
    if period == "week":
        return spread(total, working(days(*span("week", start)), active))

    weeks = [(s, working(days(s, e), active)) for s, e in month_weeks(start)]
    if not any(week_days for _, week_days in weeks):
        return breakdown(period, start, total)
    week_totals = allocate(total, [len(week_days) for _, week_days in weeks])
    rows: list[TargetRow] = []
    for (week_start, week_days), week_total in zip(weeks, week_totals, strict=True):
        rows.append(TargetRow("week", week_start, week_total))
        if week_days:
            rows.extend(spread(week_total, week_days))
    return rows


def working(day_list: list[date], work_days: set[int]) -> list[date]:
    return [d for d in day_list if d.weekday() in work_days]


def spread(total: Decimal, day_list: list[date]) -> list[TargetRow]:
    """Equal daily rows adding up to `total` (nothing to spread over: no rows)."""
    if not day_list:
        return []
    shares = allocate(max(total, Decimal(0)), [1] * len(day_list))
    return [TargetRow("day", d, v) for d, v in zip(day_list, shares, strict=True)]


def only_from(rows: list[TargetRow], first: date) -> list[TargetRow]:
    """The same total over the days from `first` on; the days before it get nothing.

    Unchanged when no working day is left.
    """
    left = [r.date for r in rows if r.level == "day" and r.date >= first]
    if not left:
        return rows
    shares = spread(sum((r.value for r in rows if r.level == "day"), Decimal(0)), left)
    weeks = [
        TargetRow(
            "week",
            r.date,
            sum((s.value for s in shares if 0 <= (s.date - r.date).days < 7), Decimal(0)),
        )
        for r in rows
        if r.level == "week"
    ]
    return [*weeks, *shares]


def day_status(day: date, today: date, target: Decimal | None, done: Decimal) -> DayStatus:
    if day > today:
        return "coming" if target else "off"
    if not target:
        return "hit" if done > 0 else "off"
    if done >= target:
        return "hit"
    if day == today:
        return "today"
    return "partly" if done > 0 else "missed"


def week_status(start: date, end: date, today: date, target: Decimal, done: Decimal) -> WeekStatus:
    if start > today:
        return "coming"
    if target > 0 and done >= target:
        return "hit"
    return "in_progress" if end >= today else "missed"
