from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.inbox.schemas import InboxItem, InboxItemCreate, InboxSort, InboxSorted
from app.inbox.service import InboxService, get_inbox_service
from app.inbox.sorting import sort_item
from app.profiles.deps import get_today

router = APIRouter(prefix="/api/inbox", tags=["inbox"])


@router.get("", response_model=list[InboxItem], operation_id="listInbox")
async def list_inbox(inbox: InboxService = Depends(get_inbox_service)) -> list[InboxItem]:
    """Items not sorted yet, newest first."""
    return await inbox.unsorted()


@router.post(
    "",
    response_model=InboxItem,
    status_code=status.HTTP_201_CREATED,
    operation_id="createInboxItem",
    dependencies=WRITE,
)
async def create_inbox_item(
    body: InboxItemCreate, inbox: InboxService = Depends(get_inbox_service)
) -> InboxItem:
    return await inbox.capture(body.text, body.source)


@router.delete(
    "/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteInboxItem",
    dependencies=WRITE,
)
async def delete_inbox_item(
    item_id: UUID, inbox: InboxService = Depends(get_inbox_service)
) -> Response:
    await inbox.discard(item_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{item_id}/sort", response_model=InboxSorted, operation_id="sortInboxItem", dependencies=WRITE
)
async def sort(
    item_id: UUID,
    body: InboxSort,
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
) -> InboxSorted:
    """Today, a chosen day, a note, an expense (when it has an amount) or delete."""
    return await sort_item(session, user.id, today, item_id, body)
