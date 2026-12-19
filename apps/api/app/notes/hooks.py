"""Notes in other areas: Ctrl+K search and quick add ("Note: rate limiter ideas")."""

from uuid import UUID

from app.notes.schemas import PageCreate
from app.notes.service import NoteService
from app.quick_add.savers import SaveContext, saver
from app.quick_add.schemas import QuickAddPreview
from app.search.registry import PER_KIND, Query, SearchHit, search_source


@search_source
async def notes(q: Query) -> list[SearchHit]:
    hits = await NoteService(q.session, q.user_id).search(q.text, PER_KIND)
    return [SearchHit(kind="note", id=h.id, title=h.title, snippet=h.snippet) for h in hits]


@saver("note")
async def save_note(ctx: SaveContext, p: QuickAddPreview) -> UUID | None:
    page = await NoteService(ctx.session, ctx.user_id).create(PageCreate(title=p.title[:200]))
    return page.id
