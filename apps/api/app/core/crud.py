"""Shared plumbing for tables that belong to one user: fetch-or-404, add, patch, delete.

Every query here filters by user_id, so an id from another user reads as not found.
"""

from collections.abc import Callable, Iterable, Mapping
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from app.core.errors import invalid, not_found
from app.core.models import UserOwned


class Owned[R: UserOwned]:
    def __init__(self, session: AsyncSession, user_id: UUID, model: type[R], label: str) -> None:
        self.session = session
        self.user_id = user_id
        self.model = model
        self.label = label

    async def get(self, row_id: UUID) -> R:
        row = await self.session.scalar(
            select(self.model).where(self.model.id == row_id, self.model.user_id == self.user_id)
        )
        if row is None:
            raise not_found(self.label)
        return row

    async def all(
        self,
        *where: ColumnElement[bool],
        order_by: Iterable[InstrumentedAttribute[Any] | ColumnElement[Any]] = (),
    ) -> list[R]:
        rows = await self.session.scalars(
            select(self.model)
            .where(self.model.user_id == self.user_id, *where)
            .order_by(*order_by, self.model.created_at)
        )
        return list(rows)

    async def add(self, **values: Any) -> R:
        row = self.model(user_id=self.user_id, **values)  # type: ignore[call-arg]
        self.session.add(row)
        await self.session.flush()
        return row

    async def patch(
        self,
        row_id: UUID,
        changes: Mapping[str, Any],
        not_null: set[str],
        check: Callable[[R], None] | None = None,
    ) -> R:
        """Apply the fields that were sent; refuse nulls for required columns.

        `check` sees the changed row before it is written and may raise.
        """
        if nulls := sorted(k for k, v in changes.items() if v is None and k in not_null):
            raise invalid(f"These fields can't be empty: {', '.join(nulls)}")
        row = await self.get(row_id)
        for key, value in changes.items():
            setattr(row, key, value)
        if check:
            check(row)
        await self.session.flush()
        return row

    async def delete(self, row_id: UUID) -> None:
        await self.session.delete(await self.get(row_id))
        await self.session.flush()
