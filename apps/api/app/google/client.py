"""Google Calendar over HTTPS (httpx): tokens, and the events of the main calendar."""

import json
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote, urlencode

import httpx

from app.core.config import get_settings

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"  # noqa: S105  (an address, not a secret)
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
# The narrowest scope that reads and writes the events of a calendar you own.
SCOPE = "https://www.googleapis.com/auth/calendar.events.owned"
FIELDS = (
    "summary,nextPageToken,nextSyncToken,items(id,status,summary,description,start,end,"
    "recurrence,recurringEventId,originalStartTime,eventType,birthdayProperties,"
    "extendedProperties/private,updated,iCalUID,attendees(self,responseStatus))"
)
BUSY = {"rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded", "dailyLimitExceeded"}

Item = dict[str, Any]


class GoogleError(Exception):
    def __init__(self, status: int, reason: str = "") -> None:
        super().__init__(f"Google answered {status} {reason}".strip())
        self.status = status
        self.reason = reason

    @property
    def refused(self) -> bool:
        """It won't ever take this request (as opposed to not right now)."""
        return self.status in (400, 403, 409, 412) and not self.setup and self.reason not in BUSY

    @property
    def setup(self) -> bool:
        return self.reason in ("accessNotConfigured", "SERVICE_DISABLED")

    @property
    def gone(self) -> bool:
        return self.status in (404, 410)


class SignedOutError(GoogleError):
    """The saved sign-in no longer works: connect again."""


@dataclass
class Tokens:
    access: str
    refresh: str
    scopes: list[str]


def _reason(response: httpx.Response) -> str:
    try:
        error = response.json().get("error")
        if isinstance(error, str):  # the token endpoint
            return error
        return str(error["errors"][0]["reason"])
    except (json.JSONDecodeError, AttributeError, LookupError, TypeError):
        return ""


class GoogleApi:
    def __init__(
        self,
        client_id: str,
        client_secret: str,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.client_id = client_id
        self.client_secret = client_secret
        self.transport = transport

    async def _call(self, method: str, url: str, **kwargs: Any) -> Item:
        try:
            async with httpx.AsyncClient(timeout=10, transport=self.transport) as client:
                response = await client.request(method, url, **kwargs)
        except httpx.HTTPError as exc:
            raise GoogleError(0, type(exc).__name__) from exc
        if response.is_success:
            return response.json() if response.content else {}
        reason = _reason(response)
        if response.status_code == 401 or reason == "invalid_grant":
            raise SignedOutError(response.status_code, reason)
        raise GoogleError(response.status_code, reason)

    # ---------- signing in ----------

    def consent_url(self, redirect_uri: str, state: str) -> str:
        """`offline` and `consent` together always bring a refresh token."""
        query = {
            "client_id": self.client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": SCOPE,
            "access_type": "offline",
            "prompt": "consent",
            "state": state,
        }
        return f"{AUTH_URL}?{urlencode(query)}"

    async def _token(self, **form: str) -> Item:
        form |= {"client_id": self.client_id, "client_secret": self.client_secret}
        return await self._call("POST", TOKEN_URL, data=form)

    async def exchange(self, code: str, redirect_uri: str) -> Tokens:
        t = await self._token(grant_type="authorization_code", code=code, redirect_uri=redirect_uri)
        return Tokens(t["access_token"], t.get("refresh_token", ""), t.get("scope", "").split())

    async def access(self, refresh_token: str) -> str:
        t = await self._token(grant_type="refresh_token", refresh_token=refresh_token)
        return str(t["access_token"])

    async def revoke(self, refresh_token: str) -> None:
        await self._call("POST", REVOKE_URL, data={"token": refresh_token})

    # ---------- events ----------

    async def _events(self, access: str, method: str, path: str = "", **kwargs: Any) -> Item:
        return await self._call(
            method, EVENTS_URL + path, headers={"Authorization": f"Bearer {access}"}, **kwargs
        )

    async def list(self, access: str, **params: str) -> Item:
        # One attendee is enough: it's always the calendar's owner, with their answer.
        query = {"maxResults": "2500", "maxAttendees": "1", "showDeleted": "true"}
        return await self._events(
            access, "GET", params={"fields": FIELDS, "singleEvents": "false", **query, **params}
        )

    async def get(self, access: str, event_id: str) -> Item:
        return await self._events(access, "GET", _path(event_id), params={"maxAttendees": "1"})

    # Guests are never emailed about a change made here (Google's default would).

    async def insert(self, access: str, body: Item) -> Item:
        return await self._events(access, "POST", params={"sendUpdates": "none"}, json=body)

    async def patch(self, access: str, event_id: str, body: Item) -> Item:
        return await self._events(
            access, "PATCH", _path(event_id), params={"sendUpdates": "none"}, json=body
        )

    async def delete(self, access: str, event_id: str) -> None:
        await self._events(access, "DELETE", _path(event_id), params={"sendUpdates": "none"})


def _path(event_id: str) -> str:
    return "/" + quote(event_id, safe="")


def get_google() -> GoogleApi | None:
    """None until the client id and secret are set."""
    s = get_settings()
    if not s.google_client_id or not s.google_client_secret:
        return None
    return GoogleApi(s.google_client_id, s.google_client_secret)
