"""Recurrence (SPEC 3.6): RFC 5545 RRULEs expanded with dateutil, on calendar days.

Rules are stored as the RRULE body only ("FREQ=WEEKLY;BYDAY=MO,WE,FR"); the
item's own start date is DTSTART. Used by events, bills, habits and chores.
"""

from datetime import date, datetime, time, timedelta

from dateutil.rrule import rrulestr

MAX_RULE_LENGTH = 200
WEEKDAY_CODES = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]


class RecurrenceError(ValueError):
    pass


def _rule(rule: str, start: date):  # type: ignore[no-untyped-def]
    text = _clean(rule)
    if not text.startswith("FREQ=") or len(text) > MAX_RULE_LENGTH:
        raise RecurrenceError("A repeat rule starts with FREQ= and is at most 200 characters")
    try:
        return rrulestr(text, dtstart=datetime.combine(start, time.min), forceset=False)
    except (ValueError, TypeError) as exc:
        raise RecurrenceError(f"That repeat rule isn't valid: {exc}") from exc


def validate(rule: str | None, start: date) -> str | None:
    """The rule, normalised, or None. Raises RecurrenceError if it can't be used."""
    if rule is None or not rule.strip():
        return None
    _rule(rule, start)
    return _clean(rule)


def _clean(rule: str) -> str:
    return rule.strip().upper().removeprefix("RRULE:")


def occurrences(rule: str | None, start: date, lo: date, hi: date) -> list[date]:
    """Days in [lo, hi] when an item starting on `start` happens."""
    if hi < lo:
        return []
    if not rule:
        return [start] if lo <= start <= hi else []
    r = _rule(rule, start)
    found = r.between(datetime.combine(lo, time.min), datetime.combine(hi, time.max), inc=True)
    return [d.date() for d in found]


def next_occurrence(rule: str | None, start: date, after: date) -> date | None:
    """The first occurrence on or after `after`."""
    if not rule:
        return start if start >= after else None
    found = _rule(rule, start).after(datetime.combine(after, time.min) - timedelta(seconds=1))
    return found.date() if found else None


def build(
    freq: str,
    *,
    interval: int = 1,
    weekdays: list[int] | None = None,
    month_day: int | None = None,
    set_pos: int | None = None,
    until: date | None = None,
    count: int | None = None,
) -> str:
    """Compose a rule: build("MONTHLY", weekdays=[4], set_pos=-1) is the last Friday."""
    parts = [f"FREQ={freq.upper()}"]
    if interval > 1:
        parts.append(f"INTERVAL={interval}")
    if weekdays:
        parts.append("BYDAY=" + ",".join(WEEKDAY_CODES[d] for d in sorted(set(weekdays))))
    if month_day is not None:
        parts.append(f"BYMONTHDAY={month_day}")
    if set_pos is not None:
        parts.append(f"BYSETPOS={set_pos}")
    if until is not None:
        parts.append(f"UNTIL={until:%Y%m%d}T235959")
    elif count is not None:
        parts.append(f"COUNT={count}")
    return ";".join(parts)
