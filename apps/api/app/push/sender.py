"""Web push delivery with VAPID (pywebpush). Blocking, so it runs in a thread."""

import json
import logging
from dataclasses import dataclass
from typing import Protocol

import anyio
from pywebpush import WebPushException, webpush

from app.core.config import get_settings
from app.push.models import PushSubscriptionRow

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class Message:
    title: str
    body: str
    url: str
    tag: str
    snooze: str | None = None  # signed token for the notification's "Snooze 10 min"
    done: bool = False  # also offer "Done" (the same token ticks the to-do or habit)


class PushSender(Protocol):
    async def __call__(self, sub: PushSubscriptionRow, message: Message) -> bool:
        """Send; False means the subscription is gone and should be deleted."""
        ...


async def vapid_push(sub: PushSubscriptionRow, message: Message) -> bool:
    settings = get_settings()
    if not settings.vapid_private_key:
        return True  # push not configured: nothing to send, keep the subscription

    def send() -> bool:
        try:
            webpush(
                subscription_info={
                    "endpoint": sub.endpoint,
                    "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                },
                data=json.dumps(
                    {
                        "title": message.title,
                        "body": message.body,
                        "url": message.url,
                        "tag": message.tag,
                        "snooze": message.snooze,
                        "done": message.done,
                    }
                ),
                vapid_private_key=settings.vapid_private_key,
                vapid_claims={"sub": settings.vapid_subject},
                ttl=3600,
            )
        except WebPushException as exc:
            status = exc.response.status_code if exc.response is not None else None
            if status in (404, 410):
                return False
            logger.warning("Web push failed (%s)", status)
        return True

    return await anyio.to_thread.run_sync(send)


def get_push_sender() -> PushSender:
    return vapid_push
