"""Spaced revision (SPEC 3.7): a solved problem comes back 1, 3, 7 and 21 days after it
was solved. "Solved it" moves on to the next round; "Struggled" starts again at day 1."""

from datetime import date, timedelta

DAYS = (1, 3, 7, 21)
"""Days after solving for rounds 1..4."""

ROUNDS = len(DAYS)


def first_due(solved_on: date) -> date:
    return solved_on + timedelta(days=DAYS[0])


def next_review(round_: int, struggled: bool, today: date) -> tuple[int, date] | None:
    """The round and date of the next review after finishing `round_` today, or None when done.

    The gap is the difference between the rounds, so a review done on time keeps the
    1-3-7-21 schedule and a late one doesn't make the next come back too soon.
    """
    if struggled:
        return 1, today + timedelta(days=DAYS[0])
    if round_ >= ROUNDS:
        return None
    return round_ + 1, today + timedelta(days=DAYS[round_] - DAYS[round_ - 1])


def label(round_: int) -> str:
    return f"Day {DAYS[min(max(round_, 1), ROUNDS) - 1]}"
