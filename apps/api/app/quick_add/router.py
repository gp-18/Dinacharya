from dataclasses import asdict
from datetime import date

from fastapi import APIRouter, Depends, status

from app.core.rate_limit import WRITE
from app.inbox.service import InboxService, get_inbox_service
from app.profiles.deps import get_today
from app.quick_add.parser import parse
from app.quick_add.schemas import QuickAddPreview, QuickAddResult, QuickAddText
from app.todos.schemas import TodoCreate
from app.todos.service import TodoService, get_todo_service

router = APIRouter(prefix="/api/quick-add", tags=["quick-add"])

# Kinds that save as themselves today. The rest wait in the Inbox until their
# phase builds them (habits 9, bills/expenses 7, events 6, notes 8).
SAVES_AS_ITSELF = {"todo"}


def _preview(text: str, today: date) -> QuickAddPreview:
    parsed = parse(text, today)
    return QuickAddPreview(
        **asdict(parsed),
        saves_as="todo" if parsed.kind in SAVES_AS_ITSELF else "inbox",
    )


@router.post("/parse", response_model=QuickAddPreview, operation_id="previewQuickAdd")
async def preview(body: QuickAddText, today: date = Depends(get_today)) -> QuickAddPreview:
    """What a sentence would become, without saving anything."""
    return _preview(body.text, today)


@router.post(
    "",
    response_model=QuickAddResult,
    status_code=status.HTTP_201_CREATED,
    operation_id="quickAdd",
    dependencies=WRITE,
)
async def quick_add(
    body: QuickAddText,
    today: date = Depends(get_today),
    todos: TodoService = Depends(get_todo_service),
    inbox: InboxService = Depends(get_inbox_service),
) -> QuickAddResult:
    preview = _preview(body.text, today)
    if preview.saves_as == "todo" and preview.title:
        todo = await todos.create(
            TodoCreate(title=preview.title, date=preview.date, time=preview.time, tags=preview.tags)
        )
        return QuickAddResult(preview=preview, saved_as="todo", id=todo.id)
    # Keep the whole sentence so nothing is lost when it's sorted later.
    item = await inbox.capture(body.text, "quick_add")
    return QuickAddResult(
        preview=preview.model_copy(update={"saves_as": "inbox"}), saved_as="inbox", id=item.id
    )
