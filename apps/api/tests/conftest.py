"""Test wiring.

A real Postgres runs every test: CI provides one through TEST_DATABASE_URL;
locally a throwaway server starts with pgserver. A fresh database gets the
Supabase objects the migrations rely on (auth.users, auth.uid(), the
authenticated role) and then `alembic upgrade head`. Tokens are signed with a
locally generated key, so no network is needed. Each test uses new users, so
tests never see each other's data.
"""

import asyncio
import os
import tempfile
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit, urlunsplit
from uuid import UUID, uuid4

import asyncpg
import jwt
import pytest
from alembic import command
from alembic.config import Config
from cryptography.hazmat.primitives.asymmetric import ec
from httpx import ASGITransport, AsyncClient

from app.core import db
from app.core.auth import TokenVerifier, get_token_verifier
from app.core.config import get_settings
from app.core.redis import get_redis
from app.main import app
from app.profiles.deps import get_today

ISSUER = "https://test.supabase.co/auth/v1"
AUDIENCE = "authenticated"
PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())
TEST_DB = "dinacharya_test"
TODAY = date(2026, 12, 19)  # a Saturday

SUPABASE_STUBS = """
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
"""

Headers = dict[str, str]
NewUser = Callable[[], Awaitable[Headers]]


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


# ---------- database ----------


def _base_url() -> Iterator[str]:
    if url := os.environ.get("TEST_DATABASE_URL"):
        yield url
        return
    import pgserver  # dev-only dependency

    with tempfile.TemporaryDirectory() as data_dir:
        server = pgserver.get_server(Path(data_dir), cleanup_mode="stop")
        try:
            yield server.get_uri()
        finally:
            server.cleanup()


async def _create_database(base_url: str) -> str:
    conn = await asyncpg.connect(base_url)
    try:
        await conn.execute(f"drop database if exists {TEST_DB} with (force)")
        await conn.execute(f"create database {TEST_DB}")
    finally:
        await conn.close()
    # Swap only the path: a socket URL (pgserver on macOS) ends in ?host=/some/dir.
    test_url = urlunsplit(urlsplit(base_url)._replace(path=f"/{TEST_DB}"))
    conn = await asyncpg.connect(test_url)
    try:
        await conn.execute(SUPABASE_STUBS)
    finally:
        await conn.close()
    return test_url


@pytest.fixture(scope="session", autouse=True)
def database() -> Iterator[str]:
    for base_url in _base_url():
        url = asyncio.run(_create_database(base_url))
        os.environ["DATABASE_URL"] = url.replace("postgresql://", "postgresql+asyncpg://", 1)
        for cached in (get_settings, db.get_engine, db.get_sessionmaker):
            cached.cache_clear()
        alembic_ini = Path(__file__).resolve().parent.parent / "alembic.ini"
        command.upgrade(Config(str(alembic_ini)), "head")
        yield url


# ---------- app ----------


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def redis_override() -> list[Any]:
    """Tests can append a fake Redis to enable the rate limiter."""
    return []


@pytest.fixture
def today() -> list[date]:
    """The user's 'today'. Tests may replace today[0] to move the clock."""
    return [TODAY]


@pytest.fixture
async def client(redis_override: list[Any], today: list[date]) -> AsyncIterator[AsyncClient]:
    verifier = TokenVerifier(
        lambda _token: PRIVATE_KEY.public_key(), audience=AUDIENCE, issuer=ISSUER
    )
    overrides: dict[Callable[..., Any], Callable[..., Any]] = {
        get_token_verifier: lambda: verifier,
        get_redis: lambda: redis_override[0] if redis_override else None,
        get_today: lambda: today[0],
    }
    app.dependency_overrides.update(overrides)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


async def create_auth_user(user_id: UUID) -> None:
    async with db.get_engine().begin() as conn:
        await conn.exec_driver_sql("insert into auth.users (id) values ($1)", (user_id,))


@pytest.fixture
def new_user() -> NewUser:
    """Creates a Supabase user and returns Authorization headers for them."""

    async def _new_user() -> Headers:
        user_id = uuid4()
        await create_auth_user(user_id)
        return {"Authorization": f"Bearer {make_token(str(user_id))}"}

    return _new_user


async def pick_all(client: AsyncClient, headers: Headers, day: date = TODAY) -> list[Any]:
    """Pick everything the goals offer on a day, and give back its to-dos."""
    url = f"/api/todos?date={day}"
    for work in (await client.get(url, headers=headers)).json()["planned"]:
        body = {"kind": work["kind"], "id": work["id"]}
        made = await client.post("/api/todos/planned", headers=headers, json=body)
        assert made.status_code < 300, made.text
    items: list[Any] = (await client.get(url, headers=headers)).json()["items"]
    return items
