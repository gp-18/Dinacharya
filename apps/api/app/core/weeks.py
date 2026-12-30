"""Weeks run Sunday to Saturday everywhere in the app (SPEC 1)."""

from datetime import date, timedelta


def week_start(day: date) -> date:
    """The Sunday on or before `day`."""
    return day - timedelta(days=day.isoweekday() % 7)
