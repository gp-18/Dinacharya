"""Test wiring: a locally generated signing key and an in-memory profile store.

No database, network or Redis is needed; the real SQL repository and JWKS
client are swapped out through FastAPI dependency overrides.
"""

from collections.abc import AsyncIterator, Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from httpx import ASGITransport, AsyncClient

from app.core.auth import TokenVerifier, get_token_verifier
from app.core.redis import get_redis
from app.main import app
from app.profiles.repository import get_profile_repository
from app.profiles.schemas import Profile, ProfileSettings

ISSUER = "https://test.supabase.co/auth/v1"
AUDIENCE = "authenticated"
PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())


class InMemoryProfileRepository:
    def __init__(self) -> None:
        self.rows: dict[UUID, Profile] = {}

    async def get_or_create(self, user_id: UUID) -> Profile:
        if user_id not in self.rows:
            self.rows[user_id] = self._build(ProfileSettings())
        return self.rows[user_id]

    async def save(self, user_id: UUID, settings: ProfileSettings) -> Profile:
        current = await self.get_or_create(user_id)
        self.rows[user_id] = self._build(settings, id=current.id, created_at=current.created_at)
        return self.rows[user_id]

    @staticmethod
    def _build(settings: ProfileSettings, **meta: Any) -> Profile:
        now = datetime.now(UTC)
        return Profile(
            **settings.model_dump(),
            id=meta.get("id", uuid4()),
            created_at=meta.get("created_at", now),
            updated_at=now,
        )


def make_token(sub: str | None = None, *, key: Any = PRIVATE_KEY, **overrides: Any) -> str:
    now = datetime.now(UTC)
    claims = {
        "sub": sub or str(uuid4()),
        "aud": AUDIENCE,
        "iss": ISSUER,
        "iat": now,
        "exp": now + timedelta(hours=1),
        "email": "me@example.com",
        **overrides,
    }
    return jwt.encode(claims, key, algorithm="ES256")


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def repo() -> InMemoryProfileRepository:
    return InMemoryProfileRepository()


@pytest.fixture
def redis_override() -> list[Any]:
    """Tests can append a fake Redis to enable the rate limiter."""
    return []


@pytest.fixture
async def client(
    repo: InMemoryProfileRepository, redis_override: list[Any]
) -> AsyncIterator[AsyncClient]:
    verifier = TokenVerifier(
        lambda _token: PRIVATE_KEY.public_key(), audience=AUDIENCE, issuer=ISSUER
    )
    overrides: dict[Callable[..., Any], Callable[..., Any]] = {
        get_token_verifier: lambda: verifier,
        get_profile_repository: lambda: repo,
        get_redis: lambda: redis_override[0] if redis_override else None,
    }
    app.dependency_overrides.update(overrides)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def auth() -> Callable[..., dict[str, str]]:
    def _headers(sub: str | None = None) -> dict[str, str]:
        return {"Authorization": f"Bearer {make_token(sub)}"}

    return _headers
