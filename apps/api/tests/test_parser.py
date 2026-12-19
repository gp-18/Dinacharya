from datetime import date, time
from decimal import Decimal

import pytest

from app.quick_add.parser import parse

TODAY = date(2026, 12, 19)  # Saturday


def test_todo_with_time_is_today() -> None:
    p = parse("Call Rahul 7pm", TODAY)
    assert (p.kind, p.title, p.date, p.time) == ("todo", "Call Rahul", TODAY, time(19, 0))


def test_habit_on_weekdays() -> None:
    p = parse("Gym every Mon Wed Fri 7am", TODAY)
    assert p.kind == "habit"
    assert p.title == "Gym"
    assert p.weekdays == [1, 3, 5]
    assert p.rrule == "FREQ=WEEKLY;BYDAY=MO,WE,FR"
    assert p.time == time(7, 0)


def test_monthly_bill() -> None:
    p = parse("Pay internet on 5th every month 999 #bills", TODAY)
    assert p.kind == "bill"
    assert p.title == "Pay internet"
    assert p.amount == Decimal(999)
    assert p.day_of_month == 5
    assert p.rrule == "FREQ=MONTHLY;BYMONTHDAY=5"
    assert p.date == date(2027, 1, 5)
    assert p.tags == ["bills"]


def test_birthday_is_yearly_event() -> None:
    p = parse("Mom's birthday 22 Dec", TODAY)
    assert (p.kind, p.title, p.event_kind) == ("event", "Mom's birthday", "birthday")
    assert p.date == date(2026, 12, 22)
    assert p.rrule == "FREQ=YEARLY"


def test_birthday_already_passed_this_year_rolls_to_next() -> None:
    assert parse("Riya's birthday Jan 3", date(2026, 3, 1)).date == date(2027, 1, 3)
    assert parse("Dad's bday 1 Mar", TODAY).date == date(2027, 3, 1)


def test_expense() -> None:
    p = parse("Spent 340 on lunch upi", TODAY)
    assert (p.kind, p.title, p.amount, p.method) == ("expense", "lunch", Decimal(340), "upi")


def test_expense_with_rupee_sign_and_commas() -> None:
    p = parse("spent ₹1,450.50 for electricity bill", TODAY)
    assert (p.amount, p.title, p.method) == (Decimal("1450.50"), "electricity bill", None)


def test_note() -> None:
    p = parse("Note: rate limiter ideas", TODAY)
    assert (p.kind, p.title) == ("note", "rate limiter ideas")


def test_without_a_date_goes_to_inbox() -> None:
    p = parse("Read about CRDTs #learning", TODAY)
    assert (p.kind, p.title, p.tags) == ("inbox", "Read about CRDTs", ["learning"])


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Buy milk tomorrow", date(2026, 12, 20)),
        ("Dentist day after tomorrow", date(2026, 12, 21)),
        ("Submit form on Monday", date(2026, 12, 21)),
        ("Groceries sat", TODAY),
        ("Review next saturday", date(2026, 12, 26)),
        ("Renew passport 2027-02-10", date(2027, 2, 10)),
        ("Pay rent on the 1st", date(2027, 1, 1)),
        ("Book tickets Dec 31", date(2026, 12, 31)),
    ],
)
def test_dates(text: str, expected: date) -> None:
    p = parse(text, TODAY)
    assert (p.kind, p.date) == ("todo", expected)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Call 7:30 pm", time(19, 30)),
        ("Standup at 9.15am", time(9, 15)),
        ("Sync at 14:45", time(14, 45)),
        ("Lunch at noon", time(12, 0)),
        ("Midnight snack 12am", time(0, 0)),
    ],
)
def test_times(text: str, expected: time) -> None:
    assert parse(text, TODAY).time == expected


def test_other_habit_rhythms() -> None:
    assert parse("Meditate daily", TODAY).rrule == "FREQ=DAILY"
    assert parse("Water plants every 3 days", TODAY).rrule == "FREQ=DAILY;INTERVAL=3"
    assert parse("Walk every weekday 6am", TODAY).weekdays == [1, 2, 3, 4, 5]


def test_monthly_without_amount_is_a_reminder() -> None:
    p = parse("Check credit score every month on 10th", TODAY)
    assert (p.kind, p.event_kind, p.day_of_month) == ("event", "reminder", 10)


def test_invalid_dates_and_times_are_ignored() -> None:
    assert parse("Party 31 Feb", TODAY).date is None
    assert parse("Meet 13pm", TODAY).time is None
