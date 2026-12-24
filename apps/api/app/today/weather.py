"""Today's weather for the hero (SPEC 3.1): now, min and max, from Open-Meteo (free, no key).

Only the city's coordinates, rounded to about a kilometre, leave the server. Results are
cached for an hour per place and day (Redis when configured, else in memory), and any
failure returns None: the hero simply leaves the weather out.
"""

import logging
import time
from datetime import date
from typing import Any, Protocol

import httpx
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.today.schemas import Condition, Weather

logger = logging.getLogger(__name__)

OPEN_METEO = "https://api.open-meteo.com/v1/forecast"
TTL_SECONDS = 3600

# WMO weather codes, as Open-Meteo reports them.
CONDITIONS: list[tuple[range | tuple[int, ...], Condition, str]] = [
    ((0,), "clear", "Clear sky"),
    ((1, 2), "partly_cloudy", "Partly cloudy"),
    ((3,), "cloudy", "Cloudy"),
    ((45, 48), "fog", "Foggy"),
    (range(51, 58), "drizzle", "Drizzle"),
    ((*range(61, 68), *range(80, 83)), "rain", "Rain"),
    ((*range(71, 78), 85, 86), "snow", "Snow"),
    (range(95, 100), "storm", "Thunderstorm"),
]


class WeatherSource(Protocol):
    async def fetch(self, lat: float, lng: float, timezone: str) -> dict[str, Any] | None: ...


class OpenMeteo:
    async def fetch(self, lat: float, lng: float, timezone: str) -> dict[str, Any] | None:
        params: dict[str, str | float | int] = {
            "latitude": lat,
            "longitude": lng,
            "timezone": timezone,
            "current": "temperature_2m,weather_code",
            "daily": "temperature_2m_max,temperature_2m_min",
            "forecast_days": 1,
        }
        try:
            async with httpx.AsyncClient(timeout=4) as client:
                response = await client.get(OPEN_METEO, params=params)
            response.raise_for_status()
            data: dict[str, Any] = response.json()
            return data
        except (httpx.HTTPError, ValueError):
            logger.warning("Weather fetch failed", exc_info=True)
            return None


def get_weather_source() -> WeatherSource:
    return OpenMeteo()


def condition_of(code: int) -> tuple[Condition, str]:
    for codes, condition, label in CONDITIONS:
        if code in codes:
            return condition, label
    return "cloudy", "Cloudy"


def parse(data: dict[str, Any]) -> Weather | None:
    """Open-Meteo's answer to a Weather, or None when it isn't the shape we expect."""
    try:
        condition, label = condition_of(int(data["current"]["weather_code"]))
        return Weather(
            now_c=round(data["current"]["temperature_2m"]),
            min_c=round(data["daily"]["temperature_2m_min"][0]),
            max_c=round(data["daily"]["temperature_2m_max"][0]),
            condition=condition,
            label=label,
        )
    except (KeyError, IndexError, TypeError, ValueError):
        logger.warning("Unexpected weather data")
        return None


_memory: dict[str, tuple[float, Weather]] = {}


async def _read(redis: Redis | None, key: str) -> Weather | None:
    if redis is not None:
        try:
            if (hit := await redis.get(key)) is not None:
                return Weather.model_validate_json(hit)
        except (RedisError, ValueError):
            logger.warning("Weather cache read failed", exc_info=True)
        return None
    entry = _memory.get(key)
    return entry[1] if entry and entry[0] > time.monotonic() else None


async def _write(redis: Redis | None, key: str, weather: Weather) -> None:
    if redis is not None:
        try:
            await redis.set(key, weather.model_dump_json(), ex=TTL_SECONDS)
        except RedisError:
            logger.warning("Weather cache write failed", exc_info=True)
        return
    now = time.monotonic()
    for stale in [k for k, (expires, _) in _memory.items() if expires <= now]:
        del _memory[stale]
    _memory[key] = (now + TTL_SECONDS, weather)


async def todays_weather(
    source: WeatherSource, redis: Redis | None, lat: float, lng: float, timezone: str, day: date
) -> Weather | None:
    lat, lng = round(lat, 2), round(lng, 2)
    key = f"weather:{lat}:{lng}:{day}"
    if (hit := await _read(redis, key)) is not None:
        return hit
    data = await source.fetch(lat, lng, timezone)
    weather = parse(data) if data else None
    if weather is not None:
        await _write(redis, key, weather)
    return weather
