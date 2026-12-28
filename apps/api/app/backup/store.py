"""Weekly backups in Supabase Storage: a private bucket only the server's key can open.

One folder per user, one file per Sunday, the newest 8 kept."""

import logging
from datetime import datetime
from typing import Any, Protocol
from uuid import UUID

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)
BUCKET = "backups"
KEEP = 8
LINK_SECONDS = 300


class BackupStore(Protocol):
    enabled: bool

    async def put(self, user_id: UUID, name: str, content: bytes) -> bool: ...

    async def files(self, user_id: UUID) -> list[tuple[str, int, datetime | None]]:
        """(name, bytes, saved at), newest first."""
        ...

    async def delete(self, user_id: UUID, names: list[str]) -> None: ...

    async def link(self, user_id: UUID, name: str) -> str | None:
        """A download link that works for a few minutes."""
        ...


class SupabaseBackups:
    enabled = True

    def __init__(self, url: str, key: str) -> None:
        self.base = f"{url.rstrip('/')}/storage/v1"
        self.headers = {"Authorization": f"Bearer {key}", "apikey": key}

    async def _call(self, method: str, path: str, **kwargs: Any) -> httpx.Response | None:
        headers = {**self.headers, **kwargs.pop("headers", {})}
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                return await client.request(method, self.base + path, headers=headers, **kwargs)
        except httpx.HTTPError:
            logger.warning("Backup storage call failed", exc_info=True)
            return None

    async def _upload(self, user_id: UUID, name: str, content: bytes) -> bool:
        res = await self._call(
            "POST",
            f"/object/{BUCKET}/{user_id}/{name}",
            content=content,
            headers={"Content-Type": "application/json", "x-upsert": "true"},
        )
        return res is not None and res.is_success

    async def put(self, user_id: UUID, name: str, content: bytes) -> bool:
        if await self._upload(user_id, name, content):
            return True
        # The first backup ever: make the private bucket, then try once more.
        made = await self._call(
            "POST", "/bucket", json={"id": BUCKET, "name": BUCKET, "public": False}
        )
        if made is None or not made.is_success:
            return False
        return await self._upload(user_id, name, content)

    async def files(self, user_id: UUID) -> list[tuple[str, int, datetime | None]]:
        res = await self._call(
            "POST", f"/object/list/{BUCKET}", json={"prefix": f"{user_id}/", "limit": 100}
        )
        if res is None or not res.is_success:
            return []
        out = []
        for item in res.json():
            if not item.get("id"):  # a folder
                continue
            size = int((item.get("metadata") or {}).get("size") or 0)
            at = item.get("updated_at")
            out.append((str(item["name"]), size, datetime.fromisoformat(at) if at else None))
        return sorted(out, reverse=True, key=lambda f: f[0])

    async def delete(self, user_id: UUID, names: list[str]) -> None:
        await self._call(
            "DELETE", f"/object/{BUCKET}", json={"prefixes": [f"{user_id}/{n}" for n in names]}
        )

    async def link(self, user_id: UUID, name: str) -> str | None:
        res = await self._call(
            "POST", f"/object/sign/{BUCKET}/{user_id}/{name}", json={"expiresIn": LINK_SECONDS}
        )
        if res is None or not res.is_success:
            return None
        return f"{self.base}{res.json()['signedURL']}&download={name}"


class NoBackups:
    enabled = False

    async def put(self, user_id: UUID, name: str, content: bytes) -> bool:
        return False

    async def files(self, user_id: UUID) -> list[tuple[str, int, datetime | None]]:
        return []

    async def delete(self, user_id: UUID, names: list[str]) -> None:
        return None

    async def link(self, user_id: UUID, name: str) -> str | None:
        return None


def get_backup_store() -> BackupStore:
    s = get_settings()
    if s.supabase_url and s.supabase_secret_key:
        return SupabaseBackups(s.supabase_url, s.supabase_secret_key)
    return NoBackups()
