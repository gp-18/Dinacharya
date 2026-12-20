"""Sorting an Inbox item (SPEC 3.14): to Today, a chosen day, a note, an expense, or away."""

from datetime import date
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import invalid
from app.inbox.schemas import InboxSort, InboxSorted
from app.inbox.service import InboxService
from app.notes.schemas import PageCreate
from app.notes.service import NoteService
from app.quick_add.savers import SAVERS, SaveContext
from app.quick_add.service import preview
from app.todos.schemas import TodoCreate
from app.todos.service import TodoService


def _doc(text: str) -> dict[str, object]:
    return {
        "type": "doc",
        "content": [
            {"type": "paragraph", "content": [{"type": "text", "text": line}]}
            for line in text.splitlines()
            if line.strip()
        ],
    }


async def sort_item(
    session: AsyncSession, user_id: UUID, today: date, item_id: UUID, data: InboxSort
) -> InboxSorted:
    inbox = InboxService(session, user_id)
    item = await inbox.get(item_id)
    text = item.text.strip()
    made: UUID | None = None
    if data.to in ("today", "day"):
        day = today if data.to == "today" else data.date
        if day is None:
            raise invalid("Pick a day")
        if day < today:
            raise invalid("Pick today or a later day")
        made = (
            await TodoService(session, user_id, today).create(
                TodoCreate(title=text[:300], date=day)
            )
        ).id
    elif data.to == "note":
        title, _, rest = text.partition("\n")
        page = await NoteService(session, user_id).create(
            PageCreate(title=title[:200], content=_doc(rest) if rest.strip() else None)
        )
        made = page.id
    elif data.to == "expense":
        p = preview(text, today)
        save = SAVERS.get("expense")
        if p.kind != "expense" or save is None or p.amount is None:
            raise invalid('Write the amount to save it as an expense, e.g. "Spent 120 on parking"')
        made = await save(SaveContext(session, user_id, today), p)
        if made is None:
            raise invalid("Add an account in Money first, then sort this as an expense")
    await inbox.mark_sorted(item_id, data.to)
    return InboxSorted(to=data.to, id=made)
