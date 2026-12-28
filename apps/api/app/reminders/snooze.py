""" "Snooze 10 min" and "Done" on a push notification (SPEC 9).

The service worker can't use the user's sign-in, so each push carries a signed snooze token
(HMAC with a key derived from CRON_SECRET). The token names the reminder, its text and the
user, expires after a few hours, and snoozes once: its hash is the snooze row's unique key.
"Done" uses the same token to tick that to-do or habit (ticking twice changes nothing), and
"+1 glass" to count a glass of water (once per reminder).
"""

import base64
import hashlib
import hmac
import json
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select

from app.core.config import get_settings
from app.reminders.models import ReminderSnoozeRow
from app.reminders.registry import Due, Tick, reminder_source

SNOOZE_MINUTES = 10
TOKEN_HOURS = 6
# Reminders with a button that acts on the item itself, and what it says.
DONE_LABELS = {"todo": "✓ Done", "habit": "✓ Done", "water": "+1 glass"}


def _key() -> bytes | None:
    secret = get_settings().cron_secret
    if not secret:
        return None
    return hmac.new(secret.encode(), b"dinacharya:snooze:v1", hashlib.sha256).digest()


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def sign(user_id: UUID, due: Due, now: datetime) -> str | None:
    """A snooze token for this reminder, or None when there's no secret to sign with."""
    key = _key()
    if key is None:
        return None
    source, source_id = due.ref
    payload = {
        "u": str(user_id),
        "s": source,
        "i": str(source_id),
        "o": int(due.occurrence.timestamp()),
        "t": due.title[:200],
        "b": due.body[:500],
        "l": due.url[:200],
        "e": int((now + timedelta(hours=TOKEN_HOURS)).timestamp()),
    }
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    mac = _b64(hmac.new(key, body.encode(), hashlib.sha256).digest())
    return f"{body}.{mac}"


def verify(token: str, now: datetime) -> dict[str, Any] | None:
    """The payload of a genuine, unexpired token; None otherwise."""
    # "o" (the occurrence) is newer than the first tokens; Done needs it, Snooze doesn't.
    key = _key()
    if key is None or token.count(".") != 1:
        return None
    body, mac = token.split(".")
    good = _b64(hmac.new(key, body.encode(), hashlib.sha256).digest())
    if not hmac.compare_digest(mac, good):
        return None
    try:
        payload: dict[str, Any] = json.loads(_unb64(body))
        if int(payload["e"]) < now.timestamp():
            return None
        UUID(payload["u"])
        UUID(payload["i"])
    except (ValueError, KeyError, TypeError):
        return None
    return payload


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@reminder_source
async def snoozed(tick: Tick) -> list[Due]:
    rows = await tick.session.scalars(
        select(ReminderSnoozeRow).where(
            ReminderSnoozeRow.user_id == tick.user_id,
            ReminderSnoozeRow.fire_at > tick.lo,
            ReminderSnoozeRow.fire_at <= tick.hi,
        )
    )
    return [
        Due(
            source="snooze",
            source_id=r.id,
            occurrence=r.fire_at,
            offset=0,
            title=r.title,
            body=r.body,
            url=r.url,
            ref_source=r.source,
            ref_id=r.source_id,
        )
        for r in rows
    ]


def snooze_until(now: datetime | None = None) -> datetime:
    return (now or datetime.now(UTC)) + timedelta(minutes=SNOOZE_MINUTES)
