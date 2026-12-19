"""Quick add, shared by the web (N / +) and Telegram free text."""

from dataclasses import asdict
from datetime import date

from app.inbox.schemas import InboxSource
from app.inbox.service import InboxService
from app.quick_add.parser import parse
from app.quick_add.savers import SAVERS, SaveContext, saver
from app.quick_add.schemas import QuickAddPreview, QuickAddResult
from app.todos.schemas import TodoCreate
from app.todos.service import TodoService


def preview(text: str, today: date) -> QuickAddPreview:
    parsed = parse(text, today)
    saves_as = parsed.kind if parsed.kind in SAVERS else "inbox"
    return QuickAddPreview(**asdict(parsed), saves_as=saves_as)


async def save(ctx: SaveContext, text: str, source: InboxSource = "quick_add") -> QuickAddResult:
    p = preview(text, ctx.today)
    fn = SAVERS.get(p.kind)
    saved_id = await fn(ctx, p) if fn and p.title else None
    if saved_id is not None:
        return QuickAddResult(preview=p, saved_as=p.saves_as, id=saved_id)
    # Keep the whole sentence so nothing is lost when it's sorted later.
    item = await InboxService(ctx.session, ctx.user_id).capture(text, source)
    return QuickAddResult(
        preview=p.model_copy(update={"saves_as": "inbox"}), saved_as="inbox", id=item.id
    )


@saver("todo")
async def save_todo(ctx: SaveContext, p: QuickAddPreview):  # type: ignore[no-untyped-def]
    todo = await TodoService(ctx.session, ctx.user_id, ctx.today).create(
        TodoCreate(title=p.title, date=p.date, time=p.time, tags=p.tags)
    )
    return todo.id
