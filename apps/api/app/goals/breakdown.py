"""Default goal breakdown (SPEC 3.4): a target splits into weekly and daily targets.

Pure functions, no I/O. Phase 4 adds editing and re-planning on top.
"""

from dataclasses import dataclass
from datetime import date
from decimal import ROUND_FLOOR, Decimal
from typing import Literal

from app.goals.periods import Period, days, month_weeks, period_end

CENT = Decimal("0.01")
ONE = Decimal(1)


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


def breakdown(period: Period, start: date, total: Decimal) -> list[TargetRow]:
    """Weekly rows (monthly goals only) and one daily row per day of the period."""
    if period == "day":
        return [TargetRow("day", start, total)]
    if period == "week":
        week_days = days(start, period_end("week", start))
        return _day_rows(week_days, total)

    rows: list[TargetRow] = []
    weeks = month_weeks(start)
    week_totals = allocate(total, [(end - s).days + 1 for s, end in weeks])
    for (week_start, week_end), week_total in zip(weeks, week_totals, strict=True):
        rows.append(TargetRow("week", week_start, week_total))
        rows.extend(_day_rows(days(week_start, week_end), week_total))
    return rows


def _day_rows(day_list: list[date], total: Decimal) -> list[TargetRow]:
    shares = allocate(total, [1] * len(day_list))
    return [TargetRow("day", d, v) for d, v in zip(day_list, shares, strict=True)]
