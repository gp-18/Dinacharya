"""Per-user fixed-window rate limiting backed by Redis.

A no-op without Redis, and fails open if Redis is unreachable: losing the
limiter is better than locking the only user out of their planner.
"""

import logging
import time

from fastapi import Depends, HTTPException, status
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.auth import CurrentUser, get_current_user
from app.core.config import get_settings
from app.core.redis import get_redis

logger = logging.getLogger(__name__)

WINDOW_SECONDS = 60


async def limit_writes(
    user: CurrentUser = Depends(get_current_user),
    redis: Redis | None = Depends(get_redis),
) -> None:
    if redis is None:
        return
    limit = get_settings().write_rate_limit_per_minute
    window = int(time.time() // WINDOW_SECONDS)
    key = f"rl:writes:{user.id}:{window}"
    try:
        async with redis.pipeline(transaction=False) as pipe:
            pipe.incr(key)
            pipe.expire(key, WINDOW_SECONDS, nx=True)
            count, _ = await pipe.execute()
    except RedisError:
        logger.warning("Rate limiter unavailable; allowing request", exc_info=True)
        return
    if int(count) > limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many changes, try again in a minute",
            headers={"Retry-After": str(WINDOW_SECONDS)},
        )


# Add to every route that writes: `@router.post(..., dependencies=WRITE)`.
WRITE = [Depends(limit_writes)]
