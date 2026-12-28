import datetime as dt

from pydantic import Field

from app.core.schemas import Schema


class BackupImportResult(Schema):
    added: dict[str, int] = Field(description="Rows added, by table")
    skipped: int = Field(description="Rows left out: already there elsewhere, unreadable or unsafe")


class StoredFile(Schema):
    name: str
    size: int = Field(description="Bytes")
    saved_at: dt.datetime | None


class StoredBackups(Schema):
    enabled: bool = Field(description="False until SUPABASE_SECRET_KEY is set on the API")
    files: list[StoredFile] = Field(description="Newest first; the last 8 are kept")


class StoredLink(Schema):
    url: str = Field(description="Works for 5 minutes")
