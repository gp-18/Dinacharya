from datetime import date, timedelta
from decimal import Decimal

import pytest

from app.goals.breakdown import allocate, breakdown
from app.goals.periods import month_weeks, next_period, overlaps, period_start, plan_month, span
from app.goals.progress import Counts, compute_progress


def test_allocate_whole_numbers_add_up_exactly() -> None:
    parts = allocate(Decimal(60), [1] * 31)
    assert sum(parts) == 60
    assert set(parts) == {Decimal(1), Decimal(2)}
    assert parts[:29] == [Decimal(2)] * 29  # remainders go to the earliest days


def test_allocate_decimals_split_to_the_cent() -> None:
    parts = allocate(Decimal("40.5"), [1, 1, 1])
    assert sum(parts) == Decimal("40.5")
    assert parts == [Decimal("13.50"), Decimal("13.50"), Decimal("13.50")]


def test_allocate_is_proportional_to_weights() -> None:
    assert allocate(Decimal(31), [7, 7, 7, 10]) == [Decimal(7), Decimal(7), Decimal(7), Decimal(10)]


def test_allocate_rejects_empty_weights() -> None:
    with pytest.raises(ValueError):
        allocate(Decimal(1), [])


def test_month_splits_into_whole_weeks_then_days() -> None:
    rows = breakdown("month", date(2026, 12, 1), Decimal(60))
    weeks = [r for r in rows if r.level == "week"]
    days = [r for r in rows if r.level == "day"]
    # Sunday 29 November to Saturday 2 January.
    assert [str(w.date) for w in weeks] == [
        "2026-11-29",
        "2026-12-06",
        "2026-12-13",
        "2026-12-20",
        "2026-12-27",
    ]
    assert sum(w.value for w in weeks) == 60
    assert len(days) == 35
    assert sum(d.value for d in days) == 60
    # Each week's days add up to that week's target.
    for week in weeks:
        end = week.date + timedelta(days=6)
        assert sum(d.value for d in days if week.date <= d.date <= end) == week.value


def test_week_and_day_breakdowns() -> None:
    week = breakdown("week", date(2026, 12, 13), Decimal(5))
    assert [r.value for r in week] == [1, 1, 1, 1, 1, 0, 0]
    assert breakdown("day", date(2026, 12, 19), Decimal(3))[0].value == 3


def test_periods() -> None:
    assert period_start("week", date(2026, 12, 19)) == date(2026, 12, 13)  # Sunday
    assert period_start("week", date(2026, 12, 20)) == date(2026, 12, 20)
    assert period_start("month", date(2026, 12, 19)) == date(2026, 12, 1)
    assert span("month", date(2027, 1, 1)) == (date(2027, 1, 3), date(2027, 1, 30))
    assert span("month", date(2027, 2, 1)) == (date(2027, 1, 31), date(2027, 2, 27))
    assert next_period("month", date(2027, 1, 1)) == date(2027, 2, 1)
    assert next_period("week", date(2027, 1, 3)) == date(2027, 1, 10)
    january = span("month", date(2027, 1, 1))
    assert overlaps(january, (date(2027, 1, 30), date(2027, 2, 2)))
    assert not overlaps(january, span("month", date(2027, 2, 1)))


def test_every_day_is_in_one_months_plan() -> None:
    day = date(2026, 1, 1)
    while day.year < 2031:
        month = plan_month(day)
        weeks = month_weeks(month)
        assert len(weeks) in (4, 5)
        assert weeks[0][0] <= day <= weeks[-1][1]
        # The month's plan runs straight on into the next one's.
        assert month_weeks(next_period("month", month))[0][0] == weeks[-1][1] + timedelta(days=1)
        day += timedelta(days=1)


@pytest.mark.parametrize(
    ("mode", "counts", "expected"),
    [
        ("target", Counts(logged=Decimal(15)), 25),
        ("target", Counts(logged=Decimal(90)), 100),
        ("tasks", Counts(steps_done=3, steps_total=5, todos_done=9, todos_total=9), 60),
        ("tasks", Counts(todos_done=1, todos_total=4), 25),
        ("tasks", Counts(), 0),
        ("manual", Counts(), 40),
    ],
)
def test_progress(mode: str, counts: Counts, expected: int) -> None:
    progress = compute_progress(
        mode=mode, status="active", manual_progress=40, target_value=Decimal(60), counts=counts
    )
    assert progress.percent == expected


def test_done_goal_is_complete() -> None:
    progress = compute_progress(
        mode="manual", status="done", manual_progress=10, target_value=None, counts=Counts()
    )
    assert progress.percent == 100
