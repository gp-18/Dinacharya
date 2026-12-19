"""Notes: the page tree, autosave with versions, links and search (SPEC 3.11)."""

import datetime as dt
import re
from typing import Any
from uuid import UUID

from sqlalchemy import delete, func, literal_column, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import Owned
from app.core.errors import invalid
from app.goals.models import GoalRow
from app.notes import convert
from app.notes.models import EMPTY_DOC, PageLinkRow, PageRow, PageVersionRow
from app.notes.schemas import (
    Backlink,
    Crumb,
    LinkKind,
    Mention,
    NoteHit,
    Page,
    PageCreate,
    PageMove,
    PageNode,
    PageUpdate,
    Version,
)
from app.notes.templates import template
from app.people.models import PersonRow
from app.todos.models import TodoRow

KEEP_VERSIONS = 20
VERSION_EVERY = dt.timedelta(minutes=2)  # autosave runs every few seconds; keep one save per 2 min
MAX_PAGES = 5000


def ts_query(q: str) -> str | None:
    """'rate lim' -> 'rate:* & lim:*' (prefix match as you type); None if nothing is left."""
    words = re.findall(r"\w+", q.lower())[:8]
    return " & ".join(f"{w}:*" for w in words) or None


class NoteService:
    def __init__(self, session: AsyncSession, user_id: UUID) -> None:
        self.session = session
        self.user_id = user_id
        self.rows = Owned(session, user_id, PageRow, "Page")

    # ---------- tree ----------

    async def tree(self) -> list[PageNode]:
        rows = await self.session.execute(
            select(
                PageRow.id,
                PageRow.parent_id,
                PageRow.title,
                PageRow.icon,
                PageRow.favourite,
                PageRow.archived,
                PageRow.trashed_at,
                PageRow.sort_order,
                PageRow.updated_at,
            )
            .where(PageRow.user_id == self.user_id)
            .order_by(PageRow.sort_order, PageRow.created_at)
        )
        return [
            PageNode(
                id=r.id,
                parent_id=r.parent_id,
                title=r.title,
                icon=r.icon,
                favourite=r.favourite,
                archived=r.archived,
                trashed=r.trashed_at is not None,
                sort_order=r.sort_order,
                updated_at=r.updated_at,
            )
            for r in rows
        ]

    async def _parents(self) -> dict[UUID, UUID | None]:
        rows = await self.session.execute(
            select(PageRow.id, PageRow.parent_id).where(PageRow.user_id == self.user_id)
        )
        return {i: p for i, p in rows}

    @staticmethod
    def _descendants(parents: dict[UUID, UUID | None], root: UUID) -> set[UUID]:
        children: dict[UUID | None, list[UUID]] = {}
        for i, p in parents.items():
            children.setdefault(p, []).append(i)
        found, stack = set(), [root]
        while stack:
            node = stack.pop()
            for child in children.get(node, []):
                if child not in found:
                    found.add(child)
                    stack.append(child)
        return found

    # ---------- one page ----------

    async def get(self, page_id: UUID) -> Page:
        row = await self.rows.get(page_id)
        return Page(
            id=row.id,
            parent_id=row.parent_id,
            title=row.title,
            icon=row.icon,
            content=row.content,
            tags=row.tags,
            favourite=row.favourite,
            archived=row.archived,
            trashed=row.trashed_at is not None,
            updated_at=row.updated_at,
            breadcrumbs=await self._crumbs(row.parent_id),
            backlinks=await self.linked("page", page_id),
        )

    async def _crumbs(self, parent_id: UUID | None) -> list[Crumb]:
        titles = dict(
            (
                await self.session.execute(
                    select(PageRow.id, PageRow.title).where(PageRow.user_id == self.user_id)
                )
            ).all()
        )
        parents = await self._parents()
        crumbs: list[Crumb] = []
        seen: set[UUID] = set()
        while parent_id and parent_id not in seen and len(crumbs) < 20:
            seen.add(parent_id)
            crumbs.insert(0, Crumb(id=parent_id, title=titles.get(parent_id) or "Untitled"))
            parent_id = parents.get(parent_id)
        return crumbs

    async def create(self, data: PageCreate) -> Page:
        count = await self.session.scalar(
            select(func.count()).where(PageRow.user_id == self.user_id)
        )
        if (count or 0) >= MAX_PAGES:
            raise invalid(f"You have {MAX_PAGES} pages; delete some from the trash first")
        if data.parent_id:
            await self._live(data.parent_id)
        title, content = data.title, data.content
        if data.template:
            found = template(data.template)
            if found:
                title = title or found[0]
                content = content or found[1]
        content = content or dict(EMPTY_DOC)
        siblings = await self.session.scalar(
            select(func.count()).where(
                PageRow.user_id == self.user_id, PageRow.parent_id == data.parent_id
            )
        )
        row = await self.rows.add(
            parent_id=data.parent_id,
            title=title.strip(),
            icon=data.icon,
            content=content,
            text=convert.plain_text(content),
            sort_order=siblings or 0,
        )
        await self._relink(row)
        return await self.get(row.id)

    async def update(self, page_id: UUID, data: PageUpdate) -> Page:
        changes = data.model_dump(exclude_unset=True)
        row = await self.rows.get(page_id)
        if "title" in changes and changes["title"] is not None:
            changes["title"] = changes["title"].strip()
        if "tags" in changes and changes["tags"] is not None:
            changes["tags"] = sorted(
                {t.strip().lower().lstrip("#") for t in changes["tags"] if t.strip()}
            )
        content_changed = (
            "content" in changes
            and changes["content"] is not None
            and changes["content"] != row.content
        )
        if content_changed:
            changes["text"] = convert.plain_text(changes["content"])
        await self.rows.patch(
            page_id, changes, {"title", "content", "tags", "favourite", "archived"}
        )
        if content_changed or "title" in changes:
            await self._relink(row)
            await self._version(row)
        return await self.get(page_id)

    async def _relink(self, row: PageRow) -> None:
        await self.session.execute(delete(PageLinkRow).where(PageLinkRow.from_page_id == row.id))
        for kind, ident in convert.mentions(row.content):
            try:
                to_id = UUID(ident)
            except ValueError:
                continue
            if kind == "page" and to_id == row.id:
                continue
            self.session.add(
                PageLinkRow(user_id=self.user_id, from_page_id=row.id, to_type=kind, to_id=to_id)
            )
        await self.session.flush()

    async def _version(self, row: PageRow) -> None:
        last = await self.session.scalar(
            select(PageVersionRow.saved_at)
            .where(PageVersionRow.page_id == row.id)
            .order_by(PageVersionRow.saved_at.desc())
            .limit(1)
        )
        now = dt.datetime.now(dt.UTC)
        if last is not None and now - last < VERSION_EVERY:
            # Within the window, the newest version follows the latest save.
            newest = await self.session.scalar(
                select(PageVersionRow)
                .where(PageVersionRow.page_id == row.id)
                .order_by(PageVersionRow.saved_at.desc())
                .limit(1)
            )
            if newest is not None:
                newest.content, newest.title = row.content, row.title
                await self.session.flush()
                return
        self.session.add(
            PageVersionRow(
                user_id=self.user_id,
                page_id=row.id,
                title=row.title,
                content=row.content,
                saved_at=now,
            )
        )
        await self.session.flush()
        old = (
            await self.session.scalars(
                select(PageVersionRow.id)
                .where(PageVersionRow.page_id == row.id)
                .order_by(PageVersionRow.saved_at.desc())
                .offset(KEEP_VERSIONS)
            )
        ).all()
        if old:
            await self.session.execute(delete(PageVersionRow).where(PageVersionRow.id.in_(old)))

    async def versions(self, page_id: UUID) -> list[Version]:
        await self.rows.get(page_id)
        rows = await self.session.execute(
            select(PageVersionRow.id, PageVersionRow.title, PageVersionRow.saved_at)
            .where(PageVersionRow.page_id == page_id, PageVersionRow.user_id == self.user_id)
            .order_by(PageVersionRow.saved_at.desc())
        )
        return [Version(id=i, title=t, saved_at=s) for i, t, s in rows]

    async def restore_version(self, page_id: UUID, version_id: UUID) -> Page:
        version = await Owned(self.session, self.user_id, PageVersionRow, "Version").get(version_id)
        if version.page_id != page_id:
            raise invalid("That version belongs to another page")
        return await self.update(page_id, PageUpdate(title=version.title, content=version.content))

    # ---------- moving, trash ----------

    async def _live(self, page_id: UUID) -> PageRow:
        row = await self.rows.get(page_id)
        if row.trashed_at is not None:
            raise invalid("That page is in the trash")
        return row

    async def move(self, page_id: UUID, data: PageMove) -> list[PageNode]:
        row = await self._live(page_id)
        parents = await self._parents()
        if data.parent_id is not None:
            if data.parent_id == page_id or data.parent_id in self._descendants(parents, page_id):
                raise invalid("A page can't go inside itself")
            await self._live(data.parent_id)
        siblings = list(
            await self.session.scalars(
                select(PageRow)
                .where(
                    PageRow.user_id == self.user_id,
                    PageRow.parent_id.is_(None)
                    if data.parent_id is None
                    else PageRow.parent_id == data.parent_id,
                    PageRow.id != page_id,
                )
                .order_by(PageRow.sort_order, PageRow.created_at)
            )
        )
        siblings.insert(min(data.index, len(siblings)), row)
        row.parent_id = data.parent_id
        for i, sibling in enumerate(siblings):
            sibling.sort_order = i
        await self.session.flush()
        return await self.tree()

    async def trash(self, page_id: UUID) -> None:
        """The page and everything inside it go to the trash together."""
        row = await self._live(page_id)
        ids = {row.id} | self._descendants(await self._parents(), row.id)
        await self.session.execute(
            update(PageRow)
            .where(
                PageRow.user_id == self.user_id, PageRow.id.in_(ids), PageRow.trashed_at.is_(None)
            )
            .values(trashed_at=func.now(), favourite=False)
        )

    async def restore(self, page_id: UUID) -> None:
        row = await self.rows.get(page_id)
        if row.trashed_at is None:
            return
        ids = {row.id} | self._descendants(await self._parents(), row.id)
        await self.session.execute(
            update(PageRow)
            .where(
                PageRow.user_id == self.user_id,
                PageRow.id.in_(ids),
                PageRow.trashed_at == row.trashed_at,
            )
            .values(trashed_at=None)
        )
        if row.parent_id:
            parent = await self.rows.get(row.parent_id)
            if parent.trashed_at is not None:
                row.parent_id = None  # its old home is still in the trash
        await self.session.flush()

    async def delete(self, page_id: UUID) -> None:
        row = await self.rows.get(page_id)
        if row.trashed_at is None:
            raise invalid("Move the page to the trash first")
        ids = {row.id} | self._descendants(await self._parents(), row.id)
        await self.session.execute(
            delete(PageLinkRow).where(
                PageLinkRow.user_id == self.user_id,
                PageLinkRow.to_type == "page",
                PageLinkRow.to_id.in_(ids),
            )
        )
        await self.session.delete(row)
        await self.session.flush()

    async def empty_trash(self) -> int:
        ids = (
            await self.session.scalars(
                select(PageRow.id).where(
                    PageRow.user_id == self.user_id, PageRow.trashed_at.is_not(None)
                )
            )
        ).all()
        if ids:
            await self.session.execute(delete(PageRow).where(PageRow.id.in_(ids)))
        return len(ids)

    # ---------- links, search, mentions ----------

    async def linked(self, kind: LinkKind, target: UUID) -> list[Backlink]:
        rows = await self.session.execute(
            select(PageRow.id, PageRow.title, PageRow.parent_id)
            .join(PageLinkRow, PageLinkRow.from_page_id == PageRow.id)
            .where(
                PageLinkRow.user_id == self.user_id,
                PageLinkRow.to_type == kind,
                PageLinkRow.to_id == target,
                PageRow.trashed_at.is_(None),
            )
            .distinct()
            .order_by(PageRow.title)
        )
        out = []
        for page_id, title, parent_id in rows:
            crumbs = await self._crumbs(parent_id)
            out.append(
                Backlink(
                    id=page_id,
                    title=title or "Untitled",
                    breadcrumb=" · ".join(c.title for c in crumbs),
                )
            )
        return out

    async def search(self, q: str, limit: int = 20) -> list[NoteHit]:
        query = ts_query(q)
        if query is None:
            return []
        tsq = func.to_tsquery("simple", query)
        rank = func.ts_rank(PageRow.search, tsq)
        snippet = func.ts_headline(
            "simple",
            func.left(PageRow.text, 5000),
            tsq,
            literal_column("'StartSel=[[, StopSel=]], MaxWords=18, MinWords=6, ShortWord=2'"),
        )
        rows = await self.session.execute(
            select(PageRow.id, PageRow.title, snippet)
            .where(
                PageRow.user_id == self.user_id,
                PageRow.trashed_at.is_(None),
                PageRow.search.op("@@")(tsq),
            )
            .order_by(rank.desc(), PageRow.updated_at.desc())
            .limit(limit)
        )
        return [NoteHit(id=i, title=t or "Untitled", snippet=s or "") for i, t, s in rows]

    async def mention_options(self, q: str, limit: int = 6) -> list[Mention]:
        like = f"%{q.strip().replace('%', '').replace('_', '')}%"
        pages = await self.session.execute(
            select(PageRow.id, PageRow.title)
            .where(
                PageRow.user_id == self.user_id,
                PageRow.trashed_at.is_(None),
                PageRow.title.ilike(like),
            )
            .order_by(PageRow.updated_at.desc())
            .limit(limit)
        )
        todos = await self.session.execute(
            select(TodoRow.id, TodoRow.title, TodoRow.date)
            .where(
                TodoRow.user_id == self.user_id,
                TodoRow.dismissed_at.is_(None),
                TodoRow.title.ilike(like),
            )
            .order_by(TodoRow.date.desc())
            .limit(limit)
        )
        goals = await self.session.execute(
            select(GoalRow.id, GoalRow.title, GoalRow.period)
            .where(GoalRow.user_id == self.user_id, GoalRow.title.ilike(like))
            .order_by(GoalRow.period_start.desc())
            .limit(limit)
        )
        people = await self.session.execute(
            select(PersonRow.id, PersonRow.name)
            .where(PersonRow.user_id == self.user_id, PersonRow.name.ilike(like))
            .limit(limit)
        )
        return [
            *(Mention(kind="page", id=i, label=t or "Untitled", meta="Page") for i, t in pages),
            *(Mention(kind="todo", id=i, label=t, meta=f"To-do · {d:%d %b}") for i, t, d in todos),
            *(Mention(kind="goal", id=i, label=t, meta=f"Goal · {p}") for i, t, p in goals),
            *(Mention(kind="person", id=i, label=n, meta="Person") for i, n in people),
        ]

    async def markdown(self, page_id: UUID) -> tuple[str, str]:
        row = await self.rows.get(page_id)
        return row.title or "Untitled", convert.to_markdown(row.content, row.title)


def doc_or_empty(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) and value.get("type") == "doc" else dict(EMPTY_DOC)
