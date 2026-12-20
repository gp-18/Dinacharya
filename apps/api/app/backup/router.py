import json
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, File, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.backup import service
from app.backup.schemas import BackupImportResult
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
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
