from datetime import date

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.google.deps import push_after_write
from app.profiles.deps import get_today
from app.quick_add import service
from app.quick_add.savers import SaveContext
from app.quick_add.schemas import QuickAddPreview, QuickAddResult, QuickAddText

router = APIRouter(prefix="/api/quick-add", tags=["quick-add"])


@router.post("/parse", response_model=QuickAddPreview, operation_id="previewQuickAdd")
async def preview(body: QuickAddText, today: date = Depends(get_today)) -> QuickAddPreview:
    """What a sentence would become, without saving anything."""
    return service.preview(body.text, today)


@router.post(
    "",
    response_model=QuickAddResult,
    status_code=status.HTTP_201_CREATED,
    operation_id="quickAdd",
    dependencies=[Depends(push_after_write), *WRITE],
)
async def quick_add(
    body: QuickAddText,
    user: CurrentUser = Depends(get_current_user),
    today: date = Depends(get_today),
    session: AsyncSession = Depends(get_session),
) -> QuickAddResult:
    return await service.save(SaveContext(session, user.id, today), body.text)
