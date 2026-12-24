"""Streaks, completion and the heatmap, from a habit's rule and its logged days. Pure."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, timedelta

HEATMAP_DAYS = 84  # 12 weeks
LOOKBACK = 800


@dataclass(frozen=True)
class Rule:
    frequency: str  # daily | weekdays | weekly_count
    target_count: int = 1
    weekdays: tuple[int, ...] = ()
    times_per_week: int = 1
    start: date = date.min

    def scheduled(self, day: date) -> bool:
        """Whether this day asks for a check-in (weekly_count: any day may)."""
        if day < self.start:
            return False
        if self.frequency == "weekdays":
            return day.isoweekday() in self.weekdays
        return True


def week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


@dataclass(frozen=True)
class Stats:
    streak: int
    best: int
    unit: str  # "d" or "w"
    percent: int | None  # completion over 12 weeks
    done_today: bool
    missed_yesterday: bool


def _done(counts: dict[date, int], rule: Rule, day: date) -> bool:
    return counts.get(day, 0) >= rule.target_count


def _week_met(counts: dict[date, int], rule: Rule, monday: date) -> bool:
    days = sum(1 for i in range(7) if _done(counts, rule, monday + timedelta(days=i)))
    return days >= rule.times_per_week


def _daily_runs(
    counts: dict[date, int],
    rule: Rule,
    frozen: set[date],
    today: date,
    skipped: frozenset[date] = frozenset(),
) -> tuple[int, int]:
    """(current, best) in days. Today not done yet doesn't break the streak; a skipped day
    pauses it (no +1, no reset)."""
    first = max(rule.start, today - timedelta(days=LOOKBACK))
    best = run = 0
    day = first
    while day <= today:
        if rule.scheduled(day):
            if _done(counts, rule, day) or day in frozen:
                run += 1
                best = max(best, run)
            elif day != today and day not in skipped:
                run = 0
        day += timedelta(days=1)
    return run, best


def _weekly_runs(counts: dict[date, int], rule: Rule, today: date) -> tuple[int, int]:
    """(current, best) in weeks; this week counts once it's met."""
    monday = week_start(max(rule.start, today - timedelta(days=LOOKBACK)))
    this = week_start(today)
    best = run = 0
    while monday <= this:
        if _week_met(counts, rule, monday):
            run += 1
            best = max(best, run)
        elif monday != this:
            run = 0
        monday += timedelta(days=7)
    return run, best


def completion(
    counts: dict[date, int],
    rule: Rule,
    frozen: set[date],
    today: date,
    skipped: frozenset[date] = frozenset(),
) -> int | None:
    """Share of the last 12 weeks' check-ins that were made (frozen days count as kept,
    skipped days aren't asked for)."""
    first = max(rule.start, today - timedelta(days=HEATMAP_DAYS - 1))
    if first > today:
        return None
    if rule.frequency == "weekly_count":
        weeks = done = 0
        monday = week_start(first)
        while monday <= today:
            last = min(monday + timedelta(days=6), today)
            if last >= first:
                weeks += 1
                days = sum(
                    1
                    for i in range((last - monday).days + 1)
                    if _done(counts, rule, monday + timedelta(days=i))
                )
                done += min(days, rule.times_per_week)
            monday += timedelta(days=7)
        planned = weeks * rule.times_per_week
        return round(done * 100 / planned) if planned else None
    planned = kept = 0
    day = first
    while day <= today:
        made = _done(counts, rule, day)
        if rule.scheduled(day) and (made or (day != today and day not in skipped)):
            planned += 1
            kept += made or day in frozen
        day += timedelta(days=1)
    return round(kept * 100 / planned) if planned else None


def stats(
    logs: Iterable[tuple[date, int]],
    rule: Rule,
    frozen: set[date],
    today: date,
    skipped: frozenset[date] = frozenset(),
) -> Stats:
    counts = dict(logs)
    yesterday = today - timedelta(days=1)
    if rule.frequency == "weekly_count":
        streak, best = _weekly_runs(counts, rule, today)
        unit = "w"
        missed = False
    else:
        streak, best = _daily_runs(counts, rule, frozen, today, skipped)
        unit = "d"
        missed = (
            rule.scheduled(yesterday)
            and not _done(counts, rule, yesterday)
            and yesterday not in frozen
            and yesterday not in skipped
        )
    return Stats(
        streak=streak,
        best=best,
        unit=unit,
        percent=completion(counts, rule, frozen, today, skipped),
        done_today=_done(counts, rule, today),
        missed_yesterday=missed,
    )


def planned_between(rule: Rule, start: date, end: date) -> int:
    """How many check-ins a window asks for (weekly_count: pro rata by days)."""
    if end < start:
        return 0
    if rule.frequency == "weekly_count":
        days = sum(
            1 for i in range((end - start).days + 1) if start + timedelta(days=i) >= rule.start
        )
        return round(days * rule.times_per_week / 7)
    return sum(
        1 for i in range((end - start).days + 1) if rule.scheduled(start + timedelta(days=i))
    )
