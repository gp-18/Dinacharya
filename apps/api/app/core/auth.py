"""Supabase JWT verification.

Every request carries the Supabase access token as `Authorization: Bearer`.
The token is verified against the project's JWKS (asymmetric keys, cached by
PyJWKClient); `sub` becomes the user id that scopes every query.
"""

from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Protocol
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import get_settings

ALGORITHMS = ["ES256", "RS256", "EdDSA"]


@dataclass(frozen=True, slots=True)
class CurrentUser:
    id: UUID
    email: str | None = None
    name: str = ""


class KeyResolver(Protocol):
    """Finds the public key that signed a token (blocking call allowed)."""

    def __call__(self, token: str) -> Any: ...


class JwksKeyResolver:
    def __init__(self, jwks_url: str) -> None:
        self._client = jwt.PyJWKClient(jwks_url, cache_keys=True, lifespan=3600)

    def __call__(self, token: str) -> Any:
        return self._client.get_signing_key_from_jwt(token).key


class TokenVerifier:
    def __init__(self, resolve_key: KeyResolver, *, audience: str, issuer: str) -> None:
        self._resolve_key = resolve_key
        self._audience = audience
        self._issuer = issuer

    async def verify(self, token: str) -> CurrentUser:
        try:
            # PyJWKClient fetches over the network on a cache miss: keep it off the loop.
            key = await run_in_threadpool(self._resolve_key, token)
            claims = jwt.decode(
                token,
                key,
                algorithms=ALGORITHMS,
                audience=self._audience,
                issuer=self._issuer,
                options={"require": ["exp", "sub", "aud", "iss"]},
            )
            meta = claims.get("user_metadata") or {}
            name = meta.get("display_name") if isinstance(meta, dict) else None
            return CurrentUser(
                id=UUID(claims["sub"]),
                email=claims.get("email"),
                name=str(name or "").strip()[:80],
            )
        except (jwt.PyJWTError, ValueError) as exc:
            raise _unauthorized() from exc


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or missing access token",
        headers={"WWW-Authenticate": "Bearer"},
    )


@lru_cache
def get_token_verifier() -> TokenVerifier:
    settings = get_settings()
    return TokenVerifier(
        JwksKeyResolver(settings.supabase_jwks_url),
        audience=settings.jwt_audience,
        issuer=settings.jwt_issuer,
    )


_bearer = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    verifier: TokenVerifier = Depends(get_token_verifier),
) -> CurrentUser:
    if credentials is None:
        raise _unauthorized()
    return await verifier.verify(credentials.credentials)
