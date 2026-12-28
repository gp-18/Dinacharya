"""When a sync runs by itself: right after an event changes, and with the 5-minute job.

Both are dependencies that work after their `yield`, once the request's own transaction is
committed, so a slow or broken Google never delays or undoes a save or a reminder.
"""

import logging
import time
from collections.abc import AsyncIterator

from fastapi import Depends
from redis.asyncio import Redis

from app.core.auth import CurrentUser, get_current_user
from app.core.cache import invalidate
from app.core.redis import get_redis
from app.google.client import GoogleApi, get_google
from app.google.sync import linked_users, sync

logger = logging.getLogger(__name__)

PUSH_SECONDS = 8
CRON_SECONDS = 20  # for everyone together


async def push_after_write(
    user: CurrentUser = Depends(get_current_user),
    google: GoogleApi | None = Depends(get_google),
) -> AsyncIterator[None]:
    """Sends the change to Google at once. If it can't, the 5-minute job does."""
    yield
    if google is None:
        return
    try:
        await sync(google, user.id, pull=False, seconds=PUSH_SECONDS)
    except Exception:
        logger.exception("Sending an event to Google failed")


async def sync_after_run(
    google: GoogleApi | None = Depends(get_google),
    redis: Redis | None = Depends(get_redis),
) -> AsyncIterator[None]:
    """After the reminders are out: both ways, for everyone connected."""
    yield
    if google is None:
        return
    deadline = time.monotonic() + CRON_SECONDS
    try:
        users = await linked_users()
    except Exception:
        logger.exception("Couldn't look up Google Calendar links")
        return
    for user_id in users:
        left = deadline - time.monotonic()
        if left <= 0:
            return
        try:
            if await sync(google, user_id, seconds=left):
                await invalidate(redis, user_id)
        except Exception:  # one user's trouble must not stop the others
            logger.exception("Google Calendar sync failed for a user")
