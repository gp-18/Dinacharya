"""Search behind Ctrl/Cmd+K: every registered source, in registration order."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

import app.money.hooks
import app.notes.hooks  # noqa: F401  (registers search sources)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.goals.models import GoalRow
from app.inbox.models import InboxItemRow
from app.people.models import PersonRow
from app.search.registry import PER_KIND, SOURCES, SearchHit, search_source
from app.search.registry import Query as Find
from app.todos.models import TodoRow

router = APIRouter(prefix="/api/search", tags=["search"])


@search_source
async def goals(q: Find) -> list[SearchHit]:
    rows = await q.session.execute(
        select(GoalRow.id, GoalRow.title, GoalRow.period_start)
        .where(GoalRow.user_id == q.user_id, GoalRow.title.ilike(q.like, escape="\\"))
        .order_by(GoalRow.period_start.desc())
        .limit(PER_KIND)
    )
    return [SearchHit(kind="goal", id=i, title=t, date=d) for i, t, d in rows]


@search_source
async def todos(q: Find) -> list[SearchHit]:
    rows = await q.session.execute(
        select(TodoRow.id, TodoRow.title, TodoRow.date)
        .where(
            TodoRow.user_id == q.user_id,
            TodoRow.dismissed_at.is_(None),
            TodoRow.title.ilike(q.like, escape="\\"),
        )
        .order_by(TodoRow.date.desc())
        .limit(PER_KIND)
    )
    return [SearchHit(kind="todo", id=i, title=t, date=d) for i, t, d in rows]


@search_source
async def inbox(q: Find) -> list[SearchHit]:
    rows = await q.session.execute(
        select(InboxItemRow.id, InboxItemRow.text)
        .where(
            InboxItemRow.user_id == q.user_id,
            InboxItemRow.sorted_to.is_(None),
            InboxItemRow.text.ilike(q.like, escape="\\"),
        )
        .order_by(InboxItemRow.captured_at.desc())
        .limit(PER_KIND)
    )
    return [SearchHit(kind="inbox", id=i, title=t) for i, t in rows]


@search_source
async def people(q: Find) -> list[SearchHit]:
    rows = await q.session.execute(
        select(PersonRow.id, PersonRow.name)
        .where(PersonRow.user_id == q.user_id, PersonRow.name.ilike(q.like, escape="\\"))
        .order_by(PersonRow.name)
        .limit(PER_KIND)
    )
    return [SearchHit(kind="person", id=i, title=n) for i, n in rows]


@router.get("", response_model=list[SearchHit], operation_id="search")
async def search(
    q: str = Query(min_length=2, max_length=100),
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> list[SearchHit]:
    query = Find(session, user.id, q.strip())
    hits: list[SearchHit] = []
    for source in SOURCES:
        hits.extend(await source(query))
    return hits
