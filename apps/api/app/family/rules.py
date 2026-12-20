"""Pure rules for whose turn it is and when a plant or a person is due."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from uuid import UUID


@dataclass(frozen=True, slots=True)
class Turn:
    person: UUID | None
    next: UUID | None
    starts: date
    """The first day of this turn; a chore is done for the turn when done_for equals it."""


def turn(members: Sequence[UUID], every: str, start: date, today: date) -> Turn:
    """Members take turns from `start`; weekly turns change on Mondays."""
    length = 7 if every == "week" else 1
    anchor = start - timedelta(days=start.weekday()) if length == 7 else start
    periods = max(0, (today - anchor).days // length)
    starts = anchor + timedelta(days=periods * length)
    if not members:
        return Turn(None, None, starts)
    n = len(members)
    return Turn(members[periods % n], members[(periods + 1) % n], starts)


def due(last: date | None, every_days: int, today: date) -> date:
    """Next due day: `every_days` after the last time, or today if never."""
    return last + timedelta(days=every_days) if last else today


def days_until(day: date, today: date) -> int:
    """Negative when late."""
    return (day - today).days
