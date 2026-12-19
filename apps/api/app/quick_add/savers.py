"""How quick add saves each kind (SPEC 3.6). Areas register a saver for their kind;
a kind with no saver (or a saver that returns None) goes to the Inbox."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import date
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.quick_add.schemas import QuickAddPreview


@dataclass(frozen=True, slots=True)
class SaveContext:
    session: AsyncSession
    user_id: UUID
    today: date


Saver = Callable[[SaveContext, QuickAddPreview], Awaitable[UUID | None]]
SAVERS: dict[str, Saver] = {}


def saver(kind: str) -> Callable[[Saver], Saver]:
    def register(fn: Saver) -> Saver:
        SAVERS[kind] = fn
        return fn

    return register
