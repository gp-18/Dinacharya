import json
from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Path, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.backup import service
from app.backup.schemas import BackupImportResult, StoredBackups, StoredFile, StoredLink
from app.backup.store import BackupStore, get_backup_store
from app.backup.weekly import save_backup
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid, not_found
from app.core.rate_limit import WRITE
from app.profiles.deps import get_profile, get_today
from app.profiles.schemas import Profile

router = APIRouter(prefix="/api/backup", tags=["backup"])


@router.get(
    "/export",
    operation_id="exportData",
    responses={200: {"content": {"application/json": {}}, "description": "The backup file"}},
)
async def export_data(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
) -> Response:
    """Everything you've put into Dinacharya as one JSON file (photos not included)."""
    data = await service.export_data(session, user.id)
    return Response(
        content=json.dumps(data, ensure_ascii=False, separators=(",", ":")),
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="dinacharya-{today.isoformat()}.json"'
        },
    )


@router.post(
    "/import", response_model=BackupImportResult, operation_id="importData", dependencies=WRITE
)
async def import_data(
    file: Annotated[UploadFile, File()],
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    _profile: Profile = Depends(get_profile),  # make sure the profile row exists
) -> BackupImportResult:
    """Merge a backup into this account: adds what's missing, never deletes."""
    result = await service.import_data(session, user.id, await file.read(service.MAX_BYTES + 1))
    return BackupImportResult(added=result.added, skipped=result.skipped)


async def _stored(store: BackupStore, user_id: UUID) -> StoredBackups:
    return StoredBackups(
        enabled=store.enabled,
        files=[
            StoredFile(name=n, size=size, saved_at=at) for n, size, at in await store.files(user_id)
        ],
    )


@router.get("/stored", response_model=StoredBackups, operation_id="storedBackups")
async def stored(
    user: CurrentUser = Depends(get_current_user),
    store: BackupStore = Depends(get_backup_store),
) -> StoredBackups:
    """The weekly backups kept in Supabase Storage."""
    return await _stored(store, user.id)


@router.post("/stored", response_model=StoredBackups, operation_id="backUpNow", dependencies=WRITE)
async def back_up_now(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
    store: BackupStore = Depends(get_backup_store),
) -> StoredBackups:
    """Save today's backup to Storage now (replaces an earlier one from today)."""
    if not store.enabled:
        raise invalid("Set SUPABASE_SECRET_KEY on the API to keep backups in Storage")
    if not await save_backup(session, user.id, today, store):
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Supabase Storage didn't take the file")
    return await _stored(store, user.id)


@router.get("/stored/{name}", response_model=StoredLink, operation_id="storedBackupLink")
async def stored_link(
    name: Annotated[str, Path(pattern=r"^dinacharya-\d{4}-\d{2}-\d{2}\.json$")],
    user: CurrentUser = Depends(get_current_user),
    store: BackupStore = Depends(get_backup_store),
) -> StoredLink:
    """A short-lived download link for one of your own stored backups."""
    url = await store.link(user.id, name)
    if url is None:
        raise not_found("Backup")
    return StoredLink(url=url)
