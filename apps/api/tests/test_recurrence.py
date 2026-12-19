from datetime import date

import pytest

from app.core.recurrence import RecurrenceError, build, next_occurrence, occurrences, validate

D = date


def test_daily_weekdays_and_chosen_days() -> None:
    start = D(2026, 12, 14)  # Monday
    assert len(occurrences("FREQ=DAILY", start, D(2026, 12, 14), D(2026, 12, 20))) == 7
    weekdays = occurrences(build("WEEKLY", weekdays=[0, 1, 2, 3, 4]), start, start, D(2026, 12, 20))
    assert [d.day for d in weekdays] == [14, 15, 16, 17, 18]
    mwf = occurrences(build("WEEKLY", weekdays=[4, 0, 2]), start, start, D(2026, 12, 27))
    assert [d.day for d in mwf] == [14, 16, 18, 21, 23, 25]


def test_every_n_days_and_monthly() -> None:
    every3 = occurrences(
        build("DAILY", interval=3), D(2026, 12, 1), D(2026, 12, 1), D(2026, 12, 10)
    )
    assert [d.day for d in every3] == [1, 4, 7, 10]
    fifth = occurrences(
        build("MONTHLY", month_day=5), D(2026, 12, 5), D(2026, 12, 1), D(2027, 3, 31)
    )
    assert fifth == [D(2026, 12, 5), D(2027, 1, 5), D(2027, 2, 5), D(2027, 3, 5)]
    last_friday = occurrences(
        build("MONTHLY", weekdays=[4], set_pos=-1), D(2026, 12, 1), D(2026, 12, 1), D(2027, 2, 28)
    )
    assert last_friday == [D(2026, 12, 25), D(2027, 1, 29), D(2027, 2, 26)]


def test_yearly_and_ends() -> None:
    birthday = occurrences("FREQ=YEARLY", D(1965, 12, 22), D(2026, 1, 1), D(2027, 12, 31))
    assert birthday == [D(2026, 12, 22), D(2027, 12, 22)]
    until = build("DAILY", until=D(2026, 12, 3))
    assert len(occurrences(until, D(2026, 12, 1), D(2026, 12, 1), D(2026, 12, 31))) == 3
    count = build("WEEKLY", weekdays=[0], count=2)
    assert len(occurrences(count, D(2026, 12, 14), D(2026, 12, 1), D(2027, 12, 31))) == 2


def test_one_off_and_next() -> None:
    assert occurrences(None, D(2026, 12, 25), D(2026, 12, 1), D(2026, 12, 31)) == [D(2026, 12, 25)]
    assert occurrences(None, D(2026, 12, 25), D(2027, 1, 1), D(2027, 1, 31)) == []
    assert next_occurrence("FREQ=YEARLY", D(1965, 12, 22), D(2026, 12, 23)) == D(2027, 12, 22)
    assert next_occurrence("FREQ=YEARLY", D(1965, 12, 22), D(2026, 12, 22)) == D(2026, 12, 22)


def test_validation() -> None:
    assert validate("rrule:freq=weekly;byday=mo", D(2026, 12, 14)) == "FREQ=WEEKLY;BYDAY=MO"
    assert validate("  ", D(2026, 12, 14)) is None
    for bad in ["BYDAY=MO", "FREQ=SOMETIMES", "FREQ=DAILY;" + "X" * 300]:
        with pytest.raises(RecurrenceError):
            validate(bad, D(2026, 12, 14))
