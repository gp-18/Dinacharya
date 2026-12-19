"""Sunrise and sunset from latitude and longitude, no API (SPEC 3.1).

The "sunrise equation" (NOAA's simplified solar model): accurate to about a
minute away from the poles, which is plenty for a day dial.
"""

import math
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta, tzinfo

J2000 = 2451545.0
UNIX_EPOCH_JD = 2440587.5
# The sun's centre is 0.833 degrees below the horizon at sunrise (refraction + radius).
HORIZON = math.radians(-0.833)
OBLIQUITY = math.radians(23.4397)


@dataclass(frozen=True)
class SunTimes:
    """Local sunrise and sunset; None when the sun never rises or never sets that day."""

    sunrise: datetime | None
    sunset: datetime | None


def _from_julian(jd: float, tz: tzinfo) -> datetime:
    return datetime.fromtimestamp((jd - UNIX_EPOCH_JD) * 86400, UTC).astimezone(tz)


def sun_times(day: date, lat: float, lng: float, tz: tzinfo) -> SunTimes:
    n = day.toordinal() + 1721425 - J2000  # days from J2000 to this date's noon
    mean_noon = n - lng / 360
    anomaly = math.radians((357.5291 + 0.98560028 * mean_noon) % 360)
    centre = (
        1.9148 * math.sin(anomaly) + 0.02 * math.sin(2 * anomaly) + 0.0003 * math.sin(3 * anomaly)
    )
    ecliptic = math.radians((math.degrees(anomaly) + centre + 180 + 102.9372) % 360)
    transit = J2000 + mean_noon + 0.0053 * math.sin(anomaly) - 0.0069 * math.sin(2 * ecliptic)
    declination = math.asin(math.sin(ecliptic) * math.sin(OBLIQUITY))
    phi = math.radians(lat)
    cos_hour = (math.sin(HORIZON) - math.sin(phi) * math.sin(declination)) / (
        math.cos(phi) * math.cos(declination)
    )
    if not -1 <= cos_hour <= 1:  # polar night or midnight sun
        return SunTimes(None, None)
    half_day = math.degrees(math.acos(cos_hour)) / 360
    return SunTimes(_from_julian(transit - half_day, tz), _from_julian(transit + half_day, tz))


def daylight(times: SunTimes) -> timedelta | None:
    if times.sunrise is None or times.sunset is None:
        return None
    return times.sunset - times.sunrise
