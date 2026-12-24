from typing import Any
from uuid import uuid4

import pytest
from httpx import AsyncClient

from tests.conftest import NewUser, create_auth_user, make_token

pytestmark = pytest.mark.anyio


async def test_first_read_creates_profile_with_defaults(
    client: AsyncClient, new_user: NewUser
) -> None:
    response = await client.get("/api/me", headers=await new_user())
    assert response.status_code == 200
    body = response.json()
    assert body["timezone"] == "Asia/Kolkata"
    assert body["currency"] == "INR"
    assert body["week_start"] == 1
    assert body["focus_capacity_ratio"] == 0.7
    assert body["apply_target_date"] == "2027-03-01"
    assert body["pomodoro"]["focus_minutes"] == 25


async def test_update_round_trips(client: AsyncClient, new_user: NewUser) -> None:
    headers = await new_user()
    profile = (await client.get("/api/me", headers=headers)).json()
    changes = {
        "display_name": "  Parth ",
        "city": "Pune",
        "theme": "dark",
        "targets": {**profile["targets"], "water": 10},
    }
    response = await client.put("/api/me", headers=headers, json={**profile, **changes})
    assert response.status_code == 200
    saved = response.json()
    assert saved["display_name"] == "Parth"
    assert saved["targets"]["water"] == 10
    assert saved["id"] == profile["id"]
    assert (await client.get("/api/me", headers=headers)).json()["city"] == "Pune"


async def test_profiles_are_scoped_per_user(client: AsyncClient, new_user: NewUser) -> None:
    alice, bob = await new_user(), await new_user()
    await client.put("/api/me", headers=alice, json={"display_name": "Alice"})
    assert (await client.get("/api/me", headers=bob)).json()["display_name"] == ""


@pytest.mark.parametrize(
    "patch",
    [
        {"timezone": "Mars/Olympus"},
        {"currency": "rupees"},
        {"week_start": 3},
        {"focus_capacity_ratio": 2},
        {"theme": "neon"},
        {"targets": {"water": -1}},
    ],
)
async def test_invalid_updates_are_rejected(
    client: AsyncClient, new_user: NewUser, patch: dict[str, Any]
) -> None:
    response = await client.put("/api/me", headers=await new_user(), json=patch)
    assert response.status_code == 422


class FakeRedis:
    """Just enough of redis.asyncio for the rate limiter's pipeline."""

    def __init__(self) -> None:
        self.counts: dict[str, int] = {}

    def pipeline(self, transaction: bool = False) -> "FakeRedis":
        self._queued: list[str] = []
        self._piped = True
        return self

    async def __aenter__(self) -> "FakeRedis":
        return self

    async def __aexit__(self, *exc: object) -> None:
        return None

    def incr(self, key: str) -> Any:
        if getattr(self, "_piped", False):
            self._queued.append(key)
            return None
        return self._bump(key)  # outside a pipeline (cache invalidation) it's awaited

    async def _bump(self, key: str) -> int:
        self.counts[key] = self.counts.get(key, 0) + 1
        return self.counts[key]

    def expire(self, key: str, seconds: int, nx: bool = False) -> None:
        return None

    async def execute(self) -> list[Any]:
        self._piped = False
        key = self._queued[0]
        self.counts[key] = self.counts.get(key, 0) + 1
        return [self.counts[key], True]


async def test_writes_are_rate_limited(
    client: AsyncClient,
    new_user: NewUser,
    redis_override: list[Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "write_rate_limit_per_minute", 2)
    redis_override.append(FakeRedis())
    headers = await new_user()
    codes = [(await client.put("/api/me", headers=headers, json={})).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


@pytest.mark.anyio
async def test_new_profile_takes_the_sign_up_name(client: AsyncClient) -> None:
    user_id = uuid4()
    await create_auth_user(user_id)
    token = make_token(str(user_id), user_metadata={"display_name": "  Parth  "})
    me = (await client.get("/api/me", headers={"Authorization": f"Bearer {token}"})).json()
    assert me["display_name"] == "Parth"


async def test_location_names_the_nearest_city_and_keeps_the_rest(
    client: AsyncClient, new_user: NewUser
) -> None:
    me = await new_user()
    await client.put("/api/me", headers=me, json={"display_name": "Parth"})
    body = {"lat": 21.17, "lng": 72.83, "timezone": "Asia/Kolkata"}
    moved = (await client.post("/api/me/location", headers=me, json=body)).json()
    assert moved["city"] == "Surat"
    assert (moved["lat"], moved["lng"]) == (21.17, 72.83)
    assert moved["display_name"] == "Parth"  # everything else stays

    abroad = {"lat": 51.51, "lng": -0.13, "timezone": "Europe/London"}
    moved = (await client.post("/api/me/location", headers=me, json=abroad)).json()
    assert (moved["city"], moved["timezone"]) == ("London", "Europe/London")

    no_zone = (
        await client.post("/api/me/location", headers=me, json={"lat": 23.03, "lng": 72.58})
    ).json()
    assert (no_zone["city"], no_zone["timezone"]) == ("Ahmedabad", "Europe/London")


@pytest.mark.parametrize(
    "body",
    [
        {"lat": 91, "lng": 0},
        {"lat": 0, "lng": 181},
        {"lat": 0, "lng": 0, "timezone": "Mars/Base"},
    ],
)
async def test_bad_locations_are_rejected(
    client: AsyncClient, new_user: NewUser, body: dict[str, object]
) -> None:
    response = await client.post("/api/me/location", headers=await new_user(), json=body)
    assert response.status_code == 422
