from datetime import date, datetime, time
from zoneinfo import ZoneInfo

import pytest

from app.gita.service import streak
from app.today.sun import daylight, sun_times

IST = ZoneInfo("Asia/Kolkata")


def _near(actual: datetime | None, expected: time, minutes: int = 3) -> bool:
    assert actual is not None
    delta = abs(
        (actual.hour * 60 + actual.minute + actual.second / 60)
        - (expected.hour * 60 + expected.minute)
    )
    return delta <= minutes


def test_ahmedabad_in_december() -> None:
    times = sun_times(date(2026, 12, 19), 23.0225, 72.5714, IST)
    assert _near(times.sunrise, time(7, 16))
    assert _near(times.sunset, time(17, 59))
    span = daylight(times)
    assert span is not None and 10.5 < span.total_seconds() / 3600 < 11


def test_london_at_midsummer() -> None:
    times = sun_times(date(2026, 6, 21), 51.5074, -0.1278, ZoneInfo("Europe/London"))
    assert _near(times.sunrise, time(4, 43))
    assert _near(times.sunset, time(21, 21))


@pytest.mark.parametrize(
    ("day", "lat"),
    [(date(2026, 12, 21), 69.65), (date(2026, 6, 21), 78.22)],  # polar night, midnight sun
)
def test_no_sunrise_near_the_poles(day: date, lat: float) -> None:
    times = sun_times(day, lat, 18.96, ZoneInfo("Europe/Oslo"))
    assert times.sunrise is None and times.sunset is None and daylight(times) is None


def test_streak_counts_back_from_today_or_yesterday() -> None:
    today = date(2026, 12, 19)
    days = {date(2026, 12, d) for d in (15, 16, 17, 18)}
    assert streak(days, today) == 4  # today not read yet: the streak still stands
    assert streak(days | {today}, today) == 5
    assert streak({date(2026, 12, 17)}, today) == 0
    assert streak(set(), today) == 0
