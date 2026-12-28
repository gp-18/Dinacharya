"""An event here and the same event in Google, in both directions. Pure, no I/O.

`Fields` is the part both sides keep in step, as plain JSON. The last agreed copy is stored
with each link; only fields that differ from it are sent, so whatever Google knows and we
don't (guests, places, video links, a long description) is never overwritten.
"""

import datetime as dt
import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup

from app.core.recurrence import RecurrenceError, validate
from app.events.models import EventRow
from app.google.client import Item

Fields = dict[str, Any]

KINDS = ("event", "birthday", "anniversary", "reminder")
SCHEDULE = ("start_date", "time", "end_date", "end_time", "tz", "rrule")
SYNCED_TYPES = ("default", "fromGmail", "focusTime", "outOfOffice", "birthday")
OPEN_LENGTH = dt.timedelta(minutes=30)  # Google needs an end; events here may have none
UNTITLED = "(No title)"
KIND_KEY, OPEN_KEY = "dinacharyaKind", "dinacharyaOpen"
_HTML = re.compile(r"</?[a-zA-Z][^>]*>")
_REPEATS = re.compile(r"FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)\b")


class UnsupportedError(ValueError):
    """Something events here can't express (for example two repeat rules at once)."""


@dataclass
class Incoming:
    fields: Fields
    skips: list[dt.date] = field(default_factory=list)


# ---------- this side ----------


def fields_of(row: EventRow, zone: str) -> Fields:
    timed = row.time is not None
    return {
        "title": row.title,
        "note": row.note,
        "kind": row.kind,
        "start_date": row.start_date.isoformat(),
        "time": row.time.isoformat() if row.time else None,
        "end_date": row.end_date.isoformat() if row.end_date else None,
        "end_time": row.end_time.isoformat() if row.end_time else None,
        "tz": (row.tz or zone) if timed else None,
        "rrule": _day_until(row.rrule),
    }


def apply(row: EventRow, f: Fields) -> None:
    row.title, row.note, row.kind = f["title"], f["note"], f["kind"]
    row.start_date = dt.date.fromisoformat(f["start_date"])
    row.time = dt.time.fromisoformat(f["time"]) if f["time"] else None
    row.end_date = dt.date.fromisoformat(f["end_date"]) if f["end_date"] else None
    row.end_time = dt.time.fromisoformat(f["end_time"]) if f["end_time"] else None
    row.tz, row.rrule = f["tz"], f["rrule"]


def schedule_changed(a: Fields, b: Fields) -> bool:
    return any(a.get(k) != b.get(k) for k in SCHEDULE)


def _day_until(rule: str | None) -> str | None:
    """Repeats here end on a day: UNTIL without a time."""
    return re.sub(r"UNTIL=(\d{8})T\d{6}Z?", r"UNTIL=\1", rule) if rule else None


# ---------- to Google ----------


def to_google(f: Fields, base: Fields | None, skips: Iterable[dt.date] = ()) -> Item:
    """What to send: everything for a new event (`base` None), otherwise what changed."""
    body: Item = {}
    if base is None or f["title"] != base.get("title"):
        body["summary"] = f["title"]
    if base is None or f["note"] != base.get("note"):
        body["description"] = f["note"]
    moved = base is None or schedule_changed(f, base)
    if moved:
        body |= _times(f)
        if f["rrule"]:
            body["recurrence"] = _recurrence(f, skips)
        elif base and base.get("rrule"):
            body["recurrence"] = []
    if moved or (base and f["kind"] != base.get("kind")):
        is_open = f["time"] is not None and f["end_time"] is None
        private = {KIND_KEY: f["kind"], OPEN_KEY: "1" if is_open else "0"}
        body["extendedProperties"] = {"private": private}
    if base is None:
        # Dinacharya sends the reminders for what's made here, so Google stays quiet.
        body["reminders"] = {"useDefault": False}
        if not f["time"]:
            body["transparency"] = "transparent"  # a birthday doesn't make the day busy
        for end in ("start", "end"):
            body[end] = {k: v for k, v in body[end].items() if v is not None}
    elif base.get("google_type") == "birthday":  # all that Google lets anyone change on its own
        body = {k: v for k, v in body.items() if k in ("summary", "start", "end")}
    return body


def _times(f: Fields) -> Item:
    start_day = dt.date.fromisoformat(f["start_date"])
    last_day = dt.date.fromisoformat(f["end_date"] or f["start_date"])
    if not f["time"]:
        after = last_day + dt.timedelta(days=1)  # Google's end is the day after
        # The nulls clear the other form when an event switches between timed and all day.
        blank = {"dateTime": None, "timeZone": None}
        return {
            "start": {"date": start_day.isoformat(), **blank},
            "end": {"date": after.isoformat(), **blank},
        }
    start = dt.datetime.combine(start_day, dt.time.fromisoformat(f["time"]))
    end = (
        dt.datetime.combine(last_day, dt.time.fromisoformat(f["end_time"]))
        if f["end_time"]
        else start + OPEN_LENGTH
    )
    return {
        name: {"dateTime": at.isoformat(), "timeZone": f["tz"], "date": None}
        for name, at in (("start", start), ("end", end))
    }


def _recurrence(f: Fields, skips: Iterable[dt.date]) -> list[str]:
    rule = f["rrule"]
    skipped = sorted(skips)
    if not f["time"]:
        lines = [f"RRULE:{rule}"]
        if skipped:
            lines.append("EXDATE;VALUE=DATE:" + ",".join(f"{d:%Y%m%d}" for d in skipped))
        return lines
    zone = ZoneInfo(f["tz"])

    def utc(match: re.Match[str]) -> str:  # timed repeats end at a moment, in UTC
        day = dt.datetime.strptime(match[1], "%Y%m%d").replace(hour=23, minute=59, second=59)
        return f"UNTIL={day.replace(tzinfo=zone).astimezone(dt.UTC):%Y%m%dT%H%M%SZ}"

    lines = ["RRULE:" + re.sub(r"UNTIL=(\d{8})\b", utc, rule)]
    if skipped:
        at = dt.time.fromisoformat(f["time"])
        days = ",".join(f"{dt.datetime.combine(d, at):%Y%m%dT%H%M%S}" for d in skipped)
        lines.append(f"EXDATE;TZID={f['tz']}:{days}")
    return lines


# ---------- from Google ----------


def from_google(item: Item, zone: str) -> Incoming:
    """`zone` is the user's: one-off times are kept in it, repeats in the event's own zone."""
    lines = item.get("recurrence") or []
    private = (item.get("extendedProperties") or {}).get("private") or {}
    kind = private.get(KIND_KEY)
    if kind not in KINDS:
        kind = "birthday" if item.get("eventType") == "birthday" else "event"
    f: Fields = {
        "title": (item.get("summary") or "").strip()[:300].strip() or UNTITLED,
        "note": _plain(item.get("description") or ""),
        "kind": kind,
        "time": None,
        "end_date": None,
        "end_time": None,
        "tz": None,
        "rrule": None,
    }
    start, end = item["start"], item["end"]
    if "date" in start:
        first = dt.date.fromisoformat(start["date"])
        last = dt.date.fromisoformat(end["date"]) - dt.timedelta(days=1)
        f["start_date"] = first.isoformat()
        f["end_date"] = last.isoformat() if last > first else None
        rule, skips = _rule(lines, first, None, zone)
    else:
        tz = _zone_of(start, zone) if lines else zone
        s = dt.datetime.fromisoformat(start["dateTime"]).astimezone(ZoneInfo(tz))
        e = dt.datetime.fromisoformat(end["dateTime"]).astimezone(ZoneInfo(tz))
        f |= {"start_date": s.date().isoformat(), "time": s.time().isoformat(), "tz": tz}
        ours = private.get(OPEN_KEY) == "1" and e - s == OPEN_LENGTH
        if e > s and not ours:
            f["end_time"] = e.time().isoformat()
            f["end_date"] = e.date().isoformat() if e.date() > s.date() else None
        rule, skips = _rule(lines, s.date(), s.time(), tz)
    if kind in ("birthday", "anniversary"):
        f["end_date"] = f["end_time"] = None
    f["rrule"] = rule
    return Incoming(f, skips)


def original_day(item: Item, zone: str) -> dt.date:
    """Which day of the series a moved or cancelled occurrence stands for."""
    at = item["originalStartTime"]
    if "date" in at:
        return dt.date.fromisoformat(at["date"])
    return dt.datetime.fromisoformat(at["dateTime"]).astimezone(ZoneInfo(zone)).date()


def declined(item: Item) -> bool:
    return any(
        a.get("self") and a.get("responseStatus") == "declined" for a in item.get("attendees") or []
    )


def wanted(item: Item) -> bool:
    """Not Google's working-location markers, nor birthdays it copies from Contacts."""
    kind = item.get("eventType", "default")
    if kind == "birthday":
        about = item.get("birthdayProperties") or {}
        return not about.get("contact") and about.get("type", "birthday") == "birthday"
    return kind in SYNCED_TYPES


def _plain(text: str) -> str:
    if _HTML.search(text):
        text = BeautifulSoup(text, "html.parser").get_text(" ", strip=True)
    return text.replace("\x00", "")[:1000]


def _zone_of(at: Item, zone: str) -> str:
    """The event's zone, or the user's when that's the same clock (Asia/Calcutta, say)."""
    name = at.get("timeZone") or zone
    try:
        other, own = ZoneInfo(name), ZoneInfo(zone)
    except (KeyError, ValueError):
        return zone
    year = dt.datetime.fromisoformat(at["dateTime"]).year
    months = [dt.datetime(year, m, 1) for m in range(1, 13)]
    same = all(other.utcoffset(m) == own.utcoffset(m) for m in months)
    return zone if same else name


def _rule(
    lines: list[str], start: dt.date, time: dt.time | None, zone: str
) -> tuple[str | None, list[dt.date]]:
    rules, skips = [], []
    for line in lines:
        name, _, value = line.partition(":")
        name = name.split(";")[0].upper()
        if name == "RRULE":
            rules.append(value.upper())
        elif name == "EXDATE":
            skips += [_day(v, name_zone=_tzid(line) or zone, zone=zone) for v in value.split(",")]
        else:  # RDATE, EXRULE
            raise UnsupportedError(name)
    if not rules:
        return None, []
    if len(rules) > 1 or not _REPEATS.search(rules[0]):
        raise UnsupportedError("rule")

    def until(match: re.Match[str]) -> str:
        day = _day(match[1], name_zone=zone, zone=zone)
        if time and match[1].endswith("Z"):
            at = dt.datetime.strptime(match[1], "%Y%m%dT%H%M%SZ").replace(tzinfo=dt.UTC)
            if at.astimezone(ZoneInfo(zone)).time() < time:
                day -= dt.timedelta(days=1)  # it ends before that day's turn
        elif time is None:
            day = dt.datetime.strptime(match[1][:8], "%Y%m%d").date()
        return f"UNTIL={day:%Y%m%d}"

    rule = re.sub(r"UNTIL=([0-9TZ]+)", until, rules[0])
    try:
        return validate(rule, start), sorted(set(skips))
    except RecurrenceError as exc:
        raise UnsupportedError(str(exc)) from exc


def _tzid(line: str) -> str | None:
    match = re.search(r"TZID=([^:;]+)", line)
    return match[1] if match else None


def _day(value: str, *, name_zone: str, zone: str) -> dt.date:
    """An iCalendar date or date-time as a day in `zone`."""
    if "T" not in value:
        return dt.datetime.strptime(value, "%Y%m%d").date()
    utc = value.endswith("Z")
    try:
        own = dt.UTC if utc else ZoneInfo(name_zone)
    except (KeyError, ValueError):
        own = ZoneInfo(zone)
    at = dt.datetime.strptime(value.removesuffix("Z"), "%Y%m%dT%H%M%S").replace(tzinfo=own)
    return at.astimezone(ZoneInfo(zone)).date()


def end_of(f: Fields) -> tuple[dt.date | None, dt.time | None]:
    return (
        dt.date.fromisoformat(f["end_date"]) if f["end_date"] else None,
        dt.time.fromisoformat(f["end_time"]) if f["end_time"] else None,
    )


def rezone(row: EventRow, zone: str) -> None:
    """The same moments, on `zone`'s clock (one-off timed events)."""
    if row.time is None or row.tz is None:
        return
    own, to = ZoneInfo(row.tz), ZoneInfo(zone)
    start = dt.datetime.combine(row.start_date, row.time, own).astimezone(to)
    if row.end_time:
        last = row.end_date or row.start_date
        end = dt.datetime.combine(last, row.end_time, own).astimezone(to)
        row.end_time = end.time()
        row.end_date = end.date() if end.date() > start.date() else None
    row.start_date, row.time, row.tz = start.date(), start.time(), zone
