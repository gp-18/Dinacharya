from pydantic import Field

from app.core.schemas import Schema


class BackupImportResult(Schema):
    added: dict[str, int] = Field(description="Rows added, by table")
    skipped: int = Field(description="Rows left out: already there elsewhere, unreadable or unsafe")
