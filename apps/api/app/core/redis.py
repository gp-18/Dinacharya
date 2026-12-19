"""Optional Redis (Upstash). Returns None when not configured, e.g. local dev."""

from functools import lru_cache

from redis.asyncio import Redis

from app.core.config import get_settings


@lru_cache
def get_redis() -> Redis | None:
    url = get_settings().upstash_redis_url
    if not url:
        return None
    return Redis.from_url(url, socket_timeout=2, socket_connect_timeout=2)
