from datetime import UTC, datetime, timedelta

import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from httpx import AsyncClient

from tests.conftest import NewUser, make_token

pytestmark = pytest.mark.anyio


async def _get_me(client: AsyncClient, token: str | None) -> int:
    headers = {"Authorization": f"Bearer {token}"} if token is not None else {}
    return (await client.get("/api/me", headers=headers)).status_code


async def test_missing_token_is_rejected(client: AsyncClient) -> None:
    response = await client.get("/api/me")
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize(
    "token",
    [
        "not-a-jwt",
        make_token(key=ec.generate_private_key(ec.SECP256R1())),  # wrong signer
        make_token(exp=datetime.now(UTC) - timedelta(minutes=1)),  # expired
        make_token(aud="anon"),  # wrong audience
        make_token(iss="https://evil.example/auth/v1"),  # wrong issuer
        make_token(sub="not-a-uuid"),
    ],
    ids=["garbage", "wrong-key", "expired", "audience", "issuer", "bad-sub"],
)
async def test_bad_tokens_are_rejected(client: AsyncClient, token: str) -> None:
    assert await _get_me(client, token) == 401


async def test_valid_token_is_accepted(client: AsyncClient, new_user: NewUser) -> None:
    response = await client.get("/api/me", headers=await new_user())
    assert response.status_code == 200
