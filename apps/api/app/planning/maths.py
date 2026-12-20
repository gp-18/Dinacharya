"""Pure maths for the productivity system (SPEC 3.14). Times are minutes since midnight."""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass

Span = tuple[int, int]

DAY_START = 8 * 60
DAY_END = 22 * 60
BEST_WIDTH = 2  # hours
MIN_SAMPLES = 3  # done to-dos in an area before its estimates are scaled
SCALE_FROM = 0.1  # scale only when estimates are off by 10% or more


def free_slots(busy: Iterable[Span], start: int = DAY_START, end: int = DAY_END) -> list[Span]:
    """The gaps between busy spans inside [start, end)."""
    slots: list[Span] = []
    cursor = start
    for a, b in sorted(busy):
        if b <= cursor:
            continue
        if a > cursor:
            slots.append((cursor, min(a, end)))
        cursor = max(cursor, b)
        if cursor >= end:
            break
    if cursor < end:
        slots.append((cursor, end))
    return [(a, b) for a, b in slots if b > a]


def total(spans: Iterable[Span]) -> int:
    return sum(b - a for a, b in spans)


@dataclass(frozen=True, slots=True)
class Task:
    key: str
    minutes: int
    hard: bool = False


@dataclass(frozen=True, slots=True)
class Placed:
    key: str
    start: int
    end: int


def _take(slots: list[Span], minutes: int, within: Span | None = None) -> Span | None:
    """Cut `minutes` from the first slot that fits (inside `within` if given)."""
    for i, (a, b) in enumerate(slots):
        lo, hi = (max(a, within[0]), min(b, within[1])) if within else (a, b)
        if hi - lo >= minutes:
            piece = (lo, lo + minutes)
            rest = [(a, lo), (lo + minutes, b)]
            slots[i : i + 1] = [s for s in rest if s[1] > s[0]]
            return piece
    return None


def place(
    tasks: Sequence[Task], slots: Sequence[Span], best: Span | None
) -> tuple[list[Placed], list[str]]:
    """Fit tasks into free time in order; hard ones try the best focus window first.

    Returns what was placed (sorted by start) and the keys that didn't fit.
    """
    free = list(slots)
    placed: list[Placed] = []
    left: list[str] = []
    for task in tasks:
        span = (_take(free, task.minutes, best) if task.hard and best else None) or _take(
            free, task.minutes
        )
        if span:
            placed.append(Placed(task.key, *span))
        else:
            left.append(task.key)
    return sorted(placed, key=lambda p: p.start), left


def best_window(minutes_by_hour: Mapping[int, int], width: int = BEST_WIDTH) -> int | None:
    """The first hour of the `width`-hour window with the most focus, or None with no data."""
    if not any(minutes_by_hour.values()):
        return None
    return max(
        range(24 - width + 1),
        key=lambda h: (sum(minutes_by_hour.get(h + i, 0) for i in range(width)), -h),
    )


def accuracy(pairs: Iterable[tuple[int, int]]) -> int | None:
    """How close estimates were to actual time, 0-100: sum of the smaller over the larger."""
    small = big = 0
    for est, act in pairs:
        small += min(est, act)
        big += max(est, act)
    return round(small * 100 / big) if big else None


def scale(est_total: int, actual_total: int, samples: int) -> float:
    """The factor future estimates in an area are multiplied by (1.0 = leave as is)."""
    if samples < MIN_SAMPLES or est_total <= 0:
        return 1.0
    ratio = actual_total / est_total
    return round(ratio, 2) if abs(ratio - 1) >= SCALE_FROM else 1.0


def round_up(minutes: float, step: int = 5) -> int:
    return max(step, -(-round(minutes) // step) * step)
