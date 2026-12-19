"""Alembic runs migrations through the same async engine as the app."""

import asyncio

from alembic import context
from sqlalchemy.engine import Connection

from app.core.db import get_engine
from app.core.models import Base
from app.profiles import models as _profiles  # noqa: F401  (register tables)

target_metadata = Base.metadata


def _run(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


async def _run_online() -> None:
    async with get_engine().connect() as connection:
        await connection.run_sync(_run)
    await get_engine().dispose()


if context.is_offline_mode():
    raise SystemExit("Offline mode is not supported; set DATABASE_URL and run online.")
asyncio.run(_run_online())
