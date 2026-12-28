"""Keeping the Google sign-in safe: the token is encrypted before it's stored, and the
`state` that comes back from Google proves the same person started it.

Both keys come from the client secret, so there is nothing more to configure; changing the
secret means connecting again (Google invalidates the old sign-in then anyway).
"""

import base64
import hashlib
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit
from uuid import UUID

import jwt
from cryptography.fernet import Fernet, InvalidToken

from app.google.client import GoogleApi, SignedOutError

STATE_MINUTES = 15
RETURN_PATH = "/settings/google"  # the web page Google sends the browser back to


def _key(google: GoogleApi, use: str) -> bytes:
    return hashlib.sha256(f"dinacharya:{use}:{google.client_secret}".encode()).digest()


def _box(google: GoogleApi) -> Fernet:
    return Fernet(base64.urlsafe_b64encode(_key(google, "token")))


def seal(google: GoogleApi, token: str) -> str:
    return _box(google).encrypt(token.encode()).decode()


def unseal(google: GoogleApi, sealed: str) -> str:
    try:
        return _box(google).decrypt(sealed.encode()).decode()
    except InvalidToken as exc:
        raise SignedOutError(401, "client secret changed") from exc


def valid_return(uri: str) -> bool:
    """Our own page, over HTTPS (or on this computer). Google has its own allow-list too."""
    parts = urlsplit(uri)
    local = parts.scheme == "http" and parts.hostname in ("localhost", "127.0.0.1")
    plain = not parts.query and not parts.fragment
    return plain and parts.path == RETURN_PATH and (local or parts.scheme == "https")


def make_state(google: GoogleApi, user_id: UUID, redirect_uri: str) -> str:
    expires = datetime.now(UTC) + timedelta(minutes=STATE_MINUTES)
    claims = {"sub": str(user_id), "uri": redirect_uri, "exp": expires}
    return jwt.encode(claims, _key(google, "state"), algorithm="HS256")


def read_state(google: GoogleApi, user_id: UUID, state: str) -> str | None:
    """The redirect address the sign-in started with; None if it isn't this user's or is old."""
    try:
        claims = jwt.decode(
            state, _key(google, "state"), algorithms=["HS256"], options={"require": ["exp", "sub"]}
        )
    except jwt.InvalidTokenError:
        return None
    return str(claims["uri"]) if claims["sub"] == str(user_id) else None
