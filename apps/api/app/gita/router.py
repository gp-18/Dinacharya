from datetime import date

from fastapi import APIRouter, Depends, Query

from app.core.rate_limit import WRITE
from app.gita.schemas import ReadMark, Shloka
from app.gita.service import GitaService, get_gita_service

router = APIRouter(prefix="/api/gita", tags=["gita"])


@router.get("", response_model=Shloka, operation_id="getShloka")
async def get_shloka(
    day: date | None = Query(default=None, alias="date", description="Defaults to today"),
    gita: GitaService = Depends(get_gita_service),
) -> Shloka:
    return await gita.day(day or gita.today)


@router.post("/read", response_model=Shloka, operation_id="markShlokaRead", dependencies=WRITE)
async def mark_read(body: ReadMark, gita: GitaService = Depends(get_gita_service)) -> Shloka:
    return await gita.mark(body.date, read=True)


@router.delete("/read", response_model=Shloka, operation_id="unmarkShlokaRead", dependencies=WRITE)
async def unmark_read(
    day: date = Query(alias="date"), gita: GitaService = Depends(get_gita_service)
) -> Shloka:
    return await gita.mark(day, read=False)
