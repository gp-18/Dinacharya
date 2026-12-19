"""Notes in other areas: Ctrl+K search."""

from app.notes.service import NoteService
from app.search.registry import PER_KIND, Query, SearchHit, search_source


@search_source
async def notes(q: Query) -> list[SearchHit]:
    hits = await NoteService(q.session, q.user_id).search(q.text, PER_KIND)
    return [SearchHit(kind="note", id=h.id, title=h.title, snippet=h.snippet) for h in hits]
