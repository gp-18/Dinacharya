"""Budget maths (SPEC 3.10). Pure functions, tested on their own."""

import calendar
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

CENT = Decimal("0.01")


def month_start(day: date) -> date:
    return day.replace(day=1)


def month_end(day: date) -> date:
    return day.replace(day=calendar.monthrange(day.year, day.month)[1])


def add_months(day: date, months: int) -> date:
    index = day.year * 12 + day.month - 1 + months
    return date(index // 12, index % 12 + 1, 1)


def days_left(month: date, today: date) -> int:
    """Days still to spend in `month`, counting today. 0 for a past month."""
    end = month_end(month)
    if today > end:
        return 0
    start = max(today, month_start(month))
    return (end - start).days + 1


def money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def daily_budget(budget: Decimal, month: date) -> Decimal:
    return money(budget / calendar.monthrange(month.year, month.month)[1])


def safe_per_day(budget: Decimal, spent: Decimal, left: int) -> Decimal:
    """What can still be spent each day, never below zero."""
    if left <= 0:
        return Decimal(0)
    return money(max(budget - spent, Decimal(0)) / left)


def saved_percent(income: Decimal, expenses: Decimal) -> int | None:
    if income <= 0:
        return None
    return int(((income - expenses) / income * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def prorated(budget: Decimal, start: date, end: date) -> Decimal:
    """A monthly budget spread over any window, day by day (weeks can cross months)."""
    total = Decimal(0)
    day = start
    while day <= end:
        last = min(end, month_end(day))
        total += budget * ((last - day).days + 1) / calendar.monthrange(day.year, day.month)[1]
        day = date.fromordinal(last.toordinal() + 1)
    return money(total)
