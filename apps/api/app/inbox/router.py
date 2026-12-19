from uuid import UUID

from fastapi import APIRouter, Depends, Response, status

from app.core.rate_limit import WRITE
from app.inbox.schemas import InboxItem, InboxItemCreate
from app.inbox.service import InboxService, get_inbox_service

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
    return await inbox.capture(body.text, "typed")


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
