"""Per-user JSON cache in Redis for summaries (Today, Progress), SPEC 7.

Every write bumps the user's version number, so cached summaries are never
stale and nothing has to know which keys a write affects. A no-op without
Redis, and Redis errors fall back to computing the value.
"""

import json
import logging
from collections.abc import Awaitable, Callable
from uuid import UUID

from pydantic import BaseModel
from redis.asyncio import Redis
from redis.exceptions import RedisError

logger = logging.getLogger(__name__)

TTL_SECONDS = 6 * 3600


def _version_key(user_id: UUID) -> str:
    return f"v:{user_id}"


async def cached[M: BaseModel](
    redis: Redis | None,
    user_id: UUID,
    name: str,
    model: type[M],
    compute: Callable[[], Awaitable[M]],
) -> M:
    if redis is None:
        return await compute()
    try:
        version = int(await redis.get(_version_key(user_id)) or 0)
        key = f"c:{user_id}:{version}:{name}"
        if (hit := await redis.get(key)) is not None:
            return model.model_validate(json.loads(hit))
    except (RedisError, ValueError):
        logger.warning("Cache read failed; computing", exc_info=True)
        return await compute()
    value = await compute()
    try:
        await redis.set(key, value.model_dump_json(), ex=TTL_SECONDS)
    except RedisError:
        logger.warning("Cache write failed", exc_info=True)
    return value


async def invalidate(redis: Redis | None, user_id: UUID) -> None:
    if redis is None:
        return
    try:
        await redis.incr(_version_key(user_id))
    except RedisError:
        logger.warning("Cache invalidation failed", exc_info=True)
