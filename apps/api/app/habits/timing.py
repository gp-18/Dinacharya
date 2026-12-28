"""When a habit actually gets done: suggest moving its reminder there (SPEC 3.8).

Uses the time each check-in was first made, on the same day it counts for (a check-in
made later for an earlier day says nothing about the usual time)."""

from datetime import time
from statistics import median

WINDOW_DAYS = 28
MIN_SAMPLES = 5
MIN_SHIFT_MINUTES = 30
ROUND_TO = 5


def _minutes(t: time) -> int:
    return t.hour * 60 + t.minute


def usual_time(times: list[time]) -> time | None:
    """The median time of day, rounded to 5 minutes; None with fewer than 5 check-ins."""
    if len(times) < MIN_SAMPLES:
        return None
    m = int(round(median(_minutes(t) for t in times) / ROUND_TO) * ROUND_TO) % (24 * 60)
    return time(m // 60, m % 60)


def suggest(times: list[time], current: time | None) -> time | None:
    """The usual time, when there's no reminder yet or the reminder is 30+ minutes off it."""
    usual = usual_time(times)
    if usual is None:
        return None
    if current is not None and abs(_minutes(usual) - _minutes(current)) < MIN_SHIFT_MINUTES:
        return None
    return usual
