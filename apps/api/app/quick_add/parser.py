"""Quick add: turn one plain sentence into a typed item (SPEC 3.6).

    "Call Rahul 7pm"                              -> to-do today at 19:00
    "Gym every Mon Wed Fri 7am"                   -> habit, weekly on those days
    "Pay internet on 5th every month 999 #bills"  -> bill, monthly on the 5th, 999
    "Mom's birthday 22 Dec"                       -> yearly birthday event
    "Spent 340 on lunch upi"                      -> expense of 340, paid by upi
    "Note: rate limiter ideas"                    -> note
    anything without a date                       -> Inbox

Pure and deterministic: `today` is passed in. Used by the web app and, from
Phase 6, by the Telegram bot.
"""

import datetime as dt
import re
from dataclasses import dataclass, field
from datetime import date, time, timedelta
from decimal import Decimal
from typing import Literal

Kind = Literal["todo", "inbox", "habit", "bill", "event", "expense", "note"]
EventKind = Literal["birthday", "anniversary", "reminder"]

WEEKDAYS = {
    "mon": 1,
    "monday": 1,
    "tue": 2,
    "tues": 2,
    "tuesday": 2,
    "wed": 3,
    "wednesday": 3,
    "thu": 4,
    "thur": 4,
    "thurs": 4,
    "thursday": 4,
    "fri": 5,
    "friday": 5,
    "sat": 6,
    "saturday": 6,
    "sun": 7,
    "sunday": 7,
}
RRULE_DAYS = {1: "MO", 2: "TU", 3: "WE", 4: "TH", 5: "FR", 6: "SA", 7: "SU"}
MONTHS = {
    "jan": 1,
    "feb": 2,
    "mar": 3,
    "apr": 4,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "aug": 8,
    "sep": 9,
    "oct": 10,
    "nov": 11,
    "dec": 12,
}
PAYMENT_METHODS = {
    "upi",
    "cash",
    "card",
    "gpay",
    "paytm",
    "phonepe",
    "netbanking",
    "credit",
    "debit",
}

_DAY = r"(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?"
_MONTH = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?"
_ORD = r"(?:st|nd|rd|th)"
_AMOUNT = r"(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rs|rupees|/-)?"


@dataclass
class Parsed:
    kind: Kind
    title: str
    date: dt.date | None = None
    time: dt.time | None = None
    amount: Decimal | None = None
    rrule: str | None = None
    weekdays: list[int] = field(default_factory=list)
    day_of_month: int | None = None
    event_kind: EventKind | None = None
    method: str | None = None
    tags: list[str] = field(default_factory=list)


class _Text:
    """The sentence being consumed: each extractor removes what it understood."""

    def __init__(self, text: str) -> None:
        self.text = f" {text} "

    def take(self, pattern: str) -> re.Match[str] | None:
        match = re.search(pattern, self.text, flags=re.IGNORECASE)
        if match:
            self.text = self.text[: match.start()] + " " + self.text[match.end() :]
        return match

    def rest(self) -> str:
        words = re.sub(r"\s+", " ", self.text).strip(" ,.;:-")
        # Drop connector words left dangling by removed parts ("pay internet on").
        words = re.sub(
            r"^(?:(?:on|at|by|for|every)\s+)+|(?:\s+(?:on|at|by|for|every))+$",
            "",
            words,
            flags=re.I,
        )
        return words.strip(" ,.;:-")


def parse(sentence: str, today: date) -> Parsed:
    text = sentence.strip()
    if match := re.match(r"^note\s*[:\-]\s*(.+)$", text, flags=re.I | re.S):
        return Parsed(kind="note", title=match.group(1).strip())

    t = _Text(text)
    tags = [m.lower() for m in re.findall(r"#([\w-]+)", text)]
    while t.take(r"(?<!\w)#[\w-]+"):
        pass

    if t.take(r"^\s*(?:spent|paid)\b"):
        return _expense(t, tags)

    at = _time(t)
    if t.take(r"\b(?:every\s+day|daily)\b"):
        return Parsed(kind="habit", title=t.rest(), time=at, rrule="FREQ=DAILY", tags=tags)
    if m := t.take(r"\bevery\s+(\d{1,3})\s+days\b"):
        rule = f"FREQ=DAILY;INTERVAL={int(m.group(1))}"
        return Parsed(kind="habit", title=t.rest(), time=at, rrule=rule, tags=tags)
    if days := _weekly_days(t):
        rule = "FREQ=WEEKLY;BYDAY=" + ",".join(RRULE_DAYS[d] for d in days)
        return Parsed(kind="habit", title=t.rest(), time=at, rrule=rule, weekdays=days, tags=tags)
    if t.take(r"\b(?:every\s+month|monthly)\b"):
        return _monthly(t, today, at, tags)

    yearly = bool(t.take(r"\b(?:every\s+year|yearly|annually)\b"))
    when = _date(t, today)
    special = t.take(r"\b(birthday|bday|anniversary)\b")
    if special or yearly:
        # Put the word back for the title: "Mom's birthday".
        kind_word = special.group(1).lower() if special else None
        title = t.rest()
        if kind_word:
            title = f"{title} {'birthday' if kind_word == 'bday' else kind_word}".strip()
        event_kind: EventKind = (
            "anniversary" if kind_word == "anniversary" else "birthday" if kind_word else "reminder"
        )
        return Parsed(
            kind="event",
            title=title,
            date=when,
            time=at,
            rrule="FREQ=YEARLY",
            event_kind=event_kind,
            tags=tags,
        )

    if when or at:
        return Parsed(kind="todo", title=t.rest(), date=when or today, time=at, tags=tags)
    return Parsed(kind="inbox", title=t.rest() or text, tags=tags)


# ---------- pieces ----------


def _expense(t: _Text, tags: list[str]) -> Parsed:
    amount_match = t.take(_AMOUNT)
    amount = _decimal(amount_match.group(1)) if amount_match else None
    method = None
    words = t.rest().split()
    if words and words[-1].lower() in PAYMENT_METHODS:
        method = words.pop().lower()
        if words and words[-1].lower() in {"via", "by", "with"}:
            words.pop()
    title = re.sub(r"^(?:on|for)\s+", "", " ".join(words), flags=re.I)
    return Parsed(kind="expense", title=title, amount=amount, method=method, tags=tags)


def _monthly(t: _Text, today: date, at: time | None, tags: list[str]) -> Parsed:
    day_match = t.take(rf"\b(?:on\s+)?(?:the\s+)?(\d{{1,2}}){_ORD}\b") or t.take(
        r"\bon\s+(?:the\s+)?(\d{1,2})\b"
    )
    day = int(day_match.group(1)) if day_match and 1 <= int(day_match.group(1)) <= 31 else None
    amount_match = t.take(rf"(?<![\w:]){_AMOUNT}(?![\w:])")
    amount = _decimal(amount_match.group(1)) if amount_match else None
    title = t.rest()
    rule = "FREQ=MONTHLY" + (f";BYMONTHDAY={day}" if day else "")
    is_bill = amount is not None or bool(re.match(r"^(?:pay|bill)\b", title, flags=re.I))
    return Parsed(
        kind="bill" if is_bill else "event",
        title=title,
        date=_next_month_day(today, day) if day else None,
        time=at,
        amount=amount,
        rrule=rule,
        day_of_month=day,
        event_kind=None if is_bill else "reminder",
        tags=tags,
    )


def _weekly_days(t: _Text) -> list[int]:
    if t.take(r"\b(?:every\s+)?weekdays?\b"):
        return [1, 2, 3, 4, 5]
    if t.take(r"\b(?:every\s+)?weekends?\b"):
        return [6, 7]
    match = t.take(rf"\bevery\s+({_DAY}(?:\s*(?:,|and|&|\s)\s*{_DAY})*)\b")
    if not match:
        return []
    names = re.findall(_DAY, match.group(1), flags=re.I)
    return sorted({WEEKDAYS[n.lower()] for n in names if n.lower() in WEEKDAYS})


def _time(t: _Text) -> time | None:
    if m := t.take(r"\b(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b"):
        hour, minute = int(m.group(1)), int(m.group(2) or 0)
        if not (1 <= hour <= 12 and minute < 60):
            return None
        hour = hour % 12 + (12 if m.group(3).lower() == "pm" else 0)
        return time(hour, minute)
    if m := t.take(r"\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b"):
        return time(int(m.group(1)), int(m.group(2)))
    if t.take(r"\b(?:at\s+)?noon\b"):
        return time(12, 0)
    return None


def _date(t: _Text, today: date) -> date | None:
    if t.take(r"\bday\s+after\s+tomorrow\b"):
        return today + timedelta(days=2)
    if t.take(r"\b(?:tomorrow|tmrw|tmr)\b"):
        return today + timedelta(days=1)
    if t.take(r"\b(?:today|tonight)\b"):
        return today
    if m := t.take(r"\b(\d{4})-(\d{2})-(\d{2})\b"):
        return _safe_date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    if m := t.take(rf"\b(\d{{1,2}}){_ORD}?\s+({_MONTH})(?:\s+(\d{{4}}))?\b"):
        return _month_day(today, m.group(2), int(m.group(1)), m.group(3))
    if m := t.take(rf"\b({_MONTH})\s+(\d{{1,2}}){_ORD}?(?:,?\s+(\d{{4}}))?\b"):
        return _month_day(today, m.group(1), int(m.group(2)), m.group(3))
    if m := t.take(rf"\b(?:on\s+)?(next\s+|this\s+)?({_DAY})\b"):
        target = WEEKDAYS.get(m.group(2).lower())
        if target is None:
            return None
        ahead = (target - today.isoweekday()) % 7
        if m.group(1) and m.group(1).strip().lower() == "next" and ahead == 0:
            ahead = 7
        return today + timedelta(days=ahead)
    if m := t.take(rf"\bon\s+(?:the\s+)?(\d{{1,2}}){_ORD}?\b"):
        day = int(m.group(1))
        return _next_month_day(today, day) if 1 <= day <= 31 else None
    return None


def _month_day(today: date, month_word: str, day: int, year: str | None) -> date | None:
    month = MONTHS.get(month_word.lower()[:3])
    if month is None:
        return None
    if year:
        return _safe_date(int(year), month, day)
    found = _safe_date(today.year, month, day)
    if found and found < today:
        found = _safe_date(today.year + 1, month, day)
    return found


def _next_month_day(today: date, day: int) -> date | None:
    """The next date (today or later) falling on day `day` of a month."""
    year, month = today.year, today.month
    for _ in range(13):
        found = _safe_date(year, month, day)
        if found and found >= today:
            return found
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)
    return None


def _safe_date(year: int, month: int, day: int) -> date | None:
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _decimal(raw: str) -> Decimal:
    return Decimal(raw.replace(",", ""))
