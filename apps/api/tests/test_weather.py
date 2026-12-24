"""Today's weather: Open-Meteo's answer mapped, cached, and left out when it fails."""

from collections.abc import Iterator
from typing import Any

import pytest
from httpx import AsyncClient

from app.main import app
from app.today import weather
from app.today.weather import condition_of, get_weather_source, parse
from tests.conftest import Headers, NewUser

pytestmark = pytest.mark.anyio

SAMPLE = {
    "current": {"temperature_2m": 24.4, "weather_code": 2},
    "daily": {"temperature_2m_min": [13.6], "temperature_2m_max": [29.5]},
}


class FakeSource:
    def __init__(self, data: dict[str, Any] | None) -> None:
        self.data = data
        self.calls: list[tuple[float, float, str]] = []

    async def fetch(self, lat: float, lng: float, timezone: str) -> dict[str, Any] | None:
        self.calls.append((lat, lng, timezone))
        return self.data


@pytest.fixture(autouse=True)
def fresh_cache() -> Iterator[None]:
    weather._memory.clear()
    yield
    weather._memory.clear()
    app.dependency_overrides.pop(get_weather_source, None)


def use(source: FakeSource) -> FakeSource:
    app.dependency_overrides[get_weather_source] = lambda: source
    return source


def test_codes_and_parsing() -> None:
    assert condition_of(0) == ("clear", "Clear sky")
    assert condition_of(63)[0] == "rain" and condition_of(81)[0] == "rain"
    assert condition_of(96)[0] == "storm" and condition_of(1234)[0] == "cloudy"
    w = parse(SAMPLE)
    assert w is not None
    assert (w.now_c, w.min_c, w.max_c, w.condition) == (24, 14, 30, "partly_cloudy")
    assert parse({"current": {}}) is None


async def test_weather_is_fetched_once_then_cached(client: AsyncClient, new_user: NewUser) -> None:
    me: Headers = await new_user()
    source = use(FakeSource(SAMPLE))
    first = (await client.get("/api/today/weather", headers=me)).json()
    assert first == {
        "now_c": 24,
        "min_c": 14,
        "max_c": 30,
        "condition": "partly_cloudy",
        "label": "Partly cloudy",
    }
    assert source.calls == [(23.02, 72.57, "Asia/Kolkata")]  # rounded coordinates only
    assert (await client.get("/api/today/weather", headers=me)).json() == first
    assert len(source.calls) == 1


async def test_weather_failure_is_null_and_not_cached(
    client: AsyncClient, new_user: NewUser
) -> None:
    me = await new_user()
    source = use(FakeSource(None))
    response = await client.get("/api/today/weather", headers=me)
    assert response.status_code == 200 and response.json() is None
    await client.get("/api/today/weather", headers=me)
    assert len(source.calls) == 2  # a failure is retried next time


async def test_weather_needs_sign_in(client: AsyncClient) -> None:
    assert (await client.get("/api/today/weather")).status_code == 401
