"""Mood maths (SPEC 3.12). Pure."""

from collections.abc import Mapping
from datetime import date, timedelta

WORDS = {1: "Low", 2: "Meh", 3: "Okay", 4: "Good", 5: "Great"}


def word(average: float | None) -> str | None:
    """The word for the rounded average (half rounds up: 3.5 -> Good)."""
    if average is None:
        return None
    return WORDS[min(max(int(average + 0.5), 1), 5)]


def average(moods: Mapping[date, int], start: date, end: date) -> float | None:
    values = [m for d, m in moods.items() if start <= d <= end]
    return round(sum(values) / len(values), 1) if values else None


def best_and_worst(
    moods: Mapping[date, int], start: date, end: date
) -> tuple[date | None, date | None]:
    """Highest and lowest mood days; ties go to the latest day."""
    days = sorted(d for d in moods if start <= d <= end)
    if not days:
        return None, None
    best = max(reversed(days), key=lambda d: moods[d])
    worst = min(reversed(days), key=lambda d: moods[d])
    return best, worst


def week_start(day: date, first_weekday: int) -> date:
    """first_weekday is ISO: 1 = Monday, 7 = Sunday."""
    return day - timedelta(days=(day.isoweekday() - first_weekday) % 7)


def streak(days: set[date], today: date) -> int:
    """Days in a row with an entry, ending today (or yesterday if today isn't written yet)."""
    day = today if today in days else today - timedelta(days=1)
    n = 0
    while day in days:
        n += 1
        day -= timedelta(days=1)
    return n
