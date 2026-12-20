"""Days-in-a-row maths shared by the journal, prep, reading and learning."""

from collections.abc import Iterable
from datetime import date, timedelta

ONE = timedelta(days=1)


def current(days: set[date], today: date) -> int:
    """Days in a row ending today, or yesterday if today has nothing yet."""
    day = today if today in days else today - ONE
    n = 0
    while day in days:
        n += 1
        day -= ONE
    return n


def best(days: Iterable[date]) -> int:
    """The longest run of consecutive days."""
    longest = run = 0
    last: date | None = None
    for day in sorted(set(days)):
        run = run + 1 if last is not None and day - last == ONE else 1
        longest = max(longest, run)
        last = day
    return longest
