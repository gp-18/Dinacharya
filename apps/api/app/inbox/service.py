"""The Inbox: everything captured without a date (SPEC 3.14)."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import not_found
from app.inbox.models import InboxItemRow
from app.inbox.schemas import InboxItem, InboxSource, SortedTo


class InboxService:
    def __init__(self, session: AsyncSession, user_id: UUID) -> None:
        self.session = session
        self.user_id = user_id

    async def unsorted(self) -> list[InboxItem]:
        rows = await self.session.scalars(
            select(InboxItemRow)
            .where(InboxItemRow.user_id == self.user_id, InboxItemRow.sorted_to.is_(None))
            .order_by(InboxItemRow.captured_at.desc(), InboxItemRow.id)
        )
        return [InboxItem.model_validate(r, from_attributes=True) for r in rows]

    async def capture(self, text: str, source: InboxSource) -> InboxItem:
        row = InboxItemRow(user_id=self.user_id, text=text, source=source)
        self.session.add(row)
        await self.session.flush()
        await self.session.refresh(row)
        return InboxItem.model_validate(row, from_attributes=True)

    async def discard(self, item_id: UUID) -> None:
        await self.mark_sorted(item_id, "deleted")

    async def get(self, item_id: UUID) -> InboxItemRow:
        row = await self.session.scalar(
            select(InboxItemRow).where(
                InboxItemRow.id == item_id,
                InboxItemRow.user_id == self.user_id,
                InboxItemRow.sorted_to.is_(None),
            )
        )
        if row is None:
            raise not_found("Inbox item")
        return row

    async def mark_sorted(self, item_id: UUID, to: SortedTo) -> None:
        row = await self.get(item_id)
        row.sorted_to = to
        row.sorted_at = datetime.now(UTC)


def get_inbox_service(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> InboxService:
    return InboxService(session, user.id)
