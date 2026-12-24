"""The 52-week savings ladder (SPEC 3.16) as plain maths: no database, no clock."""

from datetime import date, timedelta
from fractions import Fraction

WEEKS = 52
UNIT = 5  # every weekly amount is a whole multiple of ₹5
TITLE = "A lakh in a year"
START = 75  # week 1
GOAL = 100_000  # the 52 weeks add up to this


def weekly_amounts(start: int, goal: int) -> list[int]:
    """Week 1 is `start`, every week grows by the same step, and the 52 weeks add up to
    `goal` exactly. Rounding the running total (not each week) to ₹5 keeps the sum exact
    and every week within ₹5 of the ideal ramp. Needs goal >= 52 * start."""
    step = Fraction(goal - WEEKS * start, WEEKS * (WEEKS - 1) // 2)

    def running_total(n: int) -> int:
        exact = n * start + step * n * (n - 1) / 2
        return UNIT * round(exact / UNIT)

    return [running_total(n) - running_total(n - 1) for n in range(1, WEEKS + 1)]


def monday_of(day: date) -> date:
    """Challenge weeks run Monday to Sunday, so Sunday night is the week's last chance."""
    return day - timedelta(days=day.weekday())


def week_number(start: date, day: date) -> int:
    """1 in the first week; 0 or less before it starts, above 52 after it ends."""
    return (day - start).days // 7 + 1
