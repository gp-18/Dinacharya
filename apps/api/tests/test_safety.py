"""The safety net: weekly backups in Storage, and knowing when reminders stop."""

import datetime as dt
import json
from collections.abc import Iterator
from uuid import UUID
from zoneinfo import ZoneInfo

import pytest
from httpx import AsyncClient
from sqlalchemy import select

from app.backup.store import get_backup_store
from app.backup.weekly import latest_slot, weekly_store
from app.core import db
from app.cron.health import REMINDERS, record_run
from app.main import app
from app.profiles.models import ProfileRow
from tests.conftest import TODAY, Headers, NewUser
from tests.test_reminders import FakeBot, FakePush, bot, push, secrets, subscribe, user_id

pytestmark = pytest.mark.anyio
__all__ = ["bot", "push", "secrets"]
IST = ZoneInfo("Asia/Kolkata")
CRON = {"Authorization": "Bearer cron-test"}


class FakeStore:
    enabled = True

    def __init__(self) -> None:
        self.saved: dict[tuple[UUID, str], bytes] = {}
        self.up = True

    async def put(self, user_id: UUID, name: str, content: bytes) -> bool:
        if self.up:
            self.saved[(user_id, name)] = content
        return self.up

    async def files(self, user_id: UUID) -> list[tuple[str, int, dt.datetime | None]]:
        mine = [(n, len(c), None) for (u, n), c in self.saved.items() if u == user_id]
        return sorted(mine, reverse=True)

    async def delete(self, user_id: UUID, names: list[str]) -> None:
        for n in names:
            del self.saved[(user_id, n)]

    async def link(self, user_id: UUID, name: str) -> str | None:
        return f"https://files.example/{name}" if (user_id, name) in self.saved else None


@pytest.fixture
def store() -> Iterator[FakeStore]:
    fake = FakeStore()
    app.dependency_overrides[get_backup_store] = lambda: fake
    yield fake
    app.dependency_overrides.pop(get_backup_store, None)


def test_the_slot_is_the_last_sunday_at_nine() -> None:
    def at(day: int, hour: int) -> dt.datetime:
        return dt.datetime(2026, 12, day, hour, tzinfo=IST)

    assert latest_slot(at(20, 21), IST) == at(20, 21)  # Sunday, on the dot
    assert latest_slot(at(20, 20), IST) == at(13, 21)  # Sunday, too early
    assert latest_slot(at(23, 9), IST) == at(20, 21)  # a midweek catch-up


async def test_a_week_is_saved_once_retried_after_a_failure_and_eight_are_kept(
    client: AsyncClient, new_user: NewUser, store: FakeStore
) -> None:
    me = await new_user()
    await client.get("/api/me", headers=me)
    await client.post("/api/todos", headers=me, json={"title": "Keep me"})
    uid = user_id(me)
    first = dt.datetime(2026, 10, 4, 21, 3, tzinfo=IST)
    async with db.get_sessionmaker()() as s, s.begin():
        profile = await s.scalar(select(ProfileRow).where(ProfileRow.user_id == uid))
        assert profile is not None
        store.up = False
        assert not await weekly_store(s, profile, first, store)
        store.up = True
        assert not await weekly_store(s, profile, first, store)  # waits for the daily watch
        assert await weekly_store(s, profile, first, store, retry_failed=True)
        assert not await weekly_store(s, profile, first, store, retry_failed=True)
        for week in range(1, 10):
            assert await weekly_store(s, profile, first + dt.timedelta(weeks=week), store)
    names = [n for n, _, _ in await store.files(uid)]
    assert len(names) == 8 and names[-1] == "dinacharya-2026-10-18.json"
    data = json.loads(store.saved[(uid, names[0])])
    assert [t["title"] for t in data["tables"]["todos"]] == ["Keep me"]


async def test_stored_backups_are_listed_and_private(
    client: AsyncClient, new_user: NewUser, store: FakeStore
) -> None:
    me, other = await new_user(), await new_user()
    await client.get("/api/me", headers=me)
    made = await client.post("/api/backup/stored", headers=me)
    name = f"dinacharya-{TODAY}.json"
    assert made.status_code == 200 and [f["name"] for f in made.json()["files"]] == [name]
    url = f"/api/backup/stored/{name}"
    assert (await client.get(url, headers=me)).json()["url"].endswith(name)
    assert (await client.get(url, headers=other)).status_code == 404
    assert (await client.get("/api/backup/stored", headers=other)).json()["files"] == []
    assert (await client.get("/api/backup/stored/other.txt", headers=me)).status_code == 422


async def test_without_a_key_it_says_so(client: AsyncClient, me_off: Headers) -> None:
    assert (await client.get("/api/backup/stored", headers=me_off)).json() == {
        "enabled": False,
        "files": [],
    }
    assert (await client.post("/api/backup/stored", headers=me_off)).status_code == 422


@pytest.fixture
async def me_off(new_user: NewUser, client: AsyncClient) -> Headers:
    headers = await new_user()
    await client.get("/api/me", headers=headers)
    return headers


async def set_run(at: dt.datetime) -> None:
    async with db.get_sessionmaker()() as s, s.begin():
        await record_run(s, REMINDERS, at)


async def test_health_and_the_daily_watch(
    client: AsyncClient,
    new_user: NewUser,
    secrets: None,
    push: FakePush,
    bot: FakeBot,
) -> None:
    me = await new_user()
    await client.get("/api/me", headers=me)
    await subscribe(client, me, "https://push.example/watch")
    now = dt.datetime.now(dt.UTC)

    await client.post("/api/cron/reminders", headers=CRON)
    health = (await client.get("/api/reminders/health", headers=me)).json()
    assert health["late"] is False and health["last_run_at"] is not None
    push.sent.clear()
    assert (await client.get("/api/cron/watch")).status_code == 401
    assert (await client.get("/api/cron/watch", headers=CRON)).json()["late"] is False
    assert push.sent == []

    await set_run(now - dt.timedelta(hours=3))
    assert (await client.get("/api/reminders/health", headers=me)).json()["late"] is True
    assert (await client.get("/api/cron/watch", headers=CRON)).json()["late"] is True
    assert any(m.title == "Reminders have stopped" for m in push.sent)
    await set_run(now)
