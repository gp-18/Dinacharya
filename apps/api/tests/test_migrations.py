from pathlib import Path

import asyncpg
import pytest
from alembic import command
from alembic.config import Config

USER_TABLES = {
    "profiles",
    "goals",
    "goal_targets",
    "goal_steps",
    "goal_logs",
    "todos",
    "inbox_items",
}


async def _rls_tables(database: str) -> set[str]:
    conn = await asyncpg.connect(database)
    try:
        rows = await conn.fetch(
            "select relname from pg_class"
            " where relrowsecurity and relnamespace = 'public'::regnamespace"
        )
        return {r["relname"] for r in rows}
    finally:
        await conn.close()


@pytest.mark.anyio
async def test_every_user_table_has_rls(database: str) -> None:
    assert await _rls_tables(database) >= USER_TABLES


def test_migrations_downgrade_and_upgrade_cleanly() -> None:
    config = Config(str(Path(__file__).resolve().parent.parent / "alembic.ini"))
    command.downgrade(config, "base")
    command.upgrade(config, "head")
