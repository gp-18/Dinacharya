"""Uploads to Supabase Storage with the secret key (server side; Notion import images)."""

from typing import Protocol
from uuid import UUID

import httpx

from app.core.config import get_settings

BUCKET = "note-images"
MIME = {
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "gif": "image/gif",
    "webp": "image/webp",
}


class ImageStore(Protocol):
    enabled: bool

    async def put(self, user_id: UUID, name: str, data: bytes) -> str | None:
        """Store the image; return its `storage:` src, or None if it couldn't be stored."""
        ...


class SupabaseStore:
    enabled = True

    def __init__(self, url: str, key: str) -> None:
        self.url = url.rstrip("/")
        self.key = key

    async def put(self, user_id: UUID, name: str, data: bytes) -> str | None:
        ext = name.rsplit(".", 1)[-1].lower()
        if ext not in MIME:
            return None
        path = f"{user_id}/{name}"
        async with httpx.AsyncClient(timeout=20) as client:
            res = await client.post(
                f"{self.url}/storage/v1/object/{BUCKET}/{path}",
                content=data,
                headers={
                    "Authorization": f"Bearer {self.key}",
                    "apikey": self.key,
                    "Content-Type": MIME[ext],
                    "x-upsert": "true",
                },
            )
        return f"storage:{BUCKET}/{path}" if res.is_success else None


class NoStore:
    enabled = False

    async def put(self, user_id: UUID, name: str, data: bytes) -> str | None:
        return None


def get_image_store() -> ImageStore:
    s = get_settings()
    if s.supabase_url and s.supabase_secret_key:
        return SupabaseStore(s.supabase_url, s.supabase_secret_key)
    return NoStore()
