"""Async database access for a serverless API behind the Supabase pooler.

Transaction-mode pooling (port 6543) does not support prepared statements
across transactions, so asyncpg's statement caches are disabled and each
prepared statement gets a unique name. The pooler already pools connections,
so the API keeps none of its own (NullPool).
"""

from collections.abc import AsyncIterator
from functools import lru_cache
from uuid import uuid4

from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

from app.core.config import get_settings


@lru_cache
def get_engine() -> AsyncEngine:
    url = make_url(get_settings().database_url).update_query_dict(
        {"prepared_statement_cache_size": "0"}
    )
    return create_async_engine(
        url,
        poolclass=NullPool,
        connect_args={
            "statement_cache_size": 0,
            "prepared_statement_name_func": lambda: f"__asyncpg_{uuid4()}__",
        },
    )


@lru_cache
def get_sessionmaker() -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(get_engine(), expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    """One transaction per request: commit on success, roll back on error."""
    async with get_sessionmaker()() as session, session.begin():
        yield session
