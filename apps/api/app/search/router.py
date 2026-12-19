"""Search behind Ctrl/Cmd+K. Later phases add notes, transactions and people."""

import datetime as dt
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.schemas import Schema
from app.goals.models import GoalRow
from app.inbox.models import InboxItemRow
from app.todos.models import TodoRow

router = APIRouter(prefix="/api/search", tags=["search"])

PER_KIND = 8


class SearchHit(Schema):
    kind: Literal["todo", "goal", "inbox"]
    id: UUID
    title: str
    date: dt.date | None


def _like(q: str) -> str:
    escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


@router.get("", response_model=list[SearchHit], operation_id="search")
async def search(
    q: str = Query(min_length=2, max_length=100),
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> list[SearchHit]:
    pattern = _like(q.strip())
    todos = await session.execute(
        select(TodoRow.id, TodoRow.title, TodoRow.date)
        .where(
            TodoRow.user_id == user.id,
            TodoRow.dismissed_at.is_(None),
            TodoRow.title.ilike(pattern, escape="\\"),
        )
        .order_by(TodoRow.date.desc())
        .limit(PER_KIND)
    )
    goals = await session.execute(
        select(GoalRow.id, GoalRow.title, GoalRow.period_start)
        .where(GoalRow.user_id == user.id, GoalRow.title.ilike(pattern, escape="\\"))
        .order_by(GoalRow.period_start.desc())
        .limit(PER_KIND)
    )
    inbox = await session.execute(
        select(InboxItemRow.id, InboxItemRow.text)
        .where(
            InboxItemRow.user_id == user.id,
            InboxItemRow.sorted_to.is_(None),
            InboxItemRow.text.ilike(pattern, escape="\\"),
        )
        .order_by(InboxItemRow.captured_at.desc())
        .limit(PER_KIND)
    )
    return [
        *(SearchHit(kind="goal", id=i, title=t, date=d) for i, t, d in goals),
        *(SearchHit(kind="todo", id=i, title=t, date=d) for i, t, d in todos),
        *(SearchHit(kind="inbox", id=i, title=t, date=None) for i, t in inbox),
    ]
