"""Times of day as minutes since midnight, for sums."""

from datetime import time

LAST_MINUTE = 24 * 60 - 1


def minutes_of(t: time) -> int:
    return t.hour * 60 + t.minute


def time_of(minutes: int) -> time:
    minutes = min(minutes, LAST_MINUTE)
    return time(minutes // 60, minutes % 60)
