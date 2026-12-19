from typing import Annotated
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

import app.notes.hooks  # noqa: F401  (search)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.notes.importer import MAX_ZIP_BYTES, NotionImporter
from app.notes.schemas import (
    Backlink,
    ImportSummary,
    LinkKind,
    Mention,
    NoteHit,
    Page,
    PageCreate,
    PageMove,
    PageNode,
    PageUpdate,
    TemplateInfo,
    Version,
)
from app.notes.service import NoteService
from app.notes.storage import ImageStore, get_image_store
from app.notes.templates import TEMPLATES

router = APIRouter(prefix="/api/notes", tags=["notes"])


def get_notes(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> NoteService:
    return NoteService(session, user.id)


Notes = Annotated[NoteService, Depends(get_notes)]


@router.get("/tree", response_model=list[PageNode], operation_id="noteTree")
async def tree(notes: Notes) -> list[PageNode]:
    """Every page (trashed ones too, flagged), in sibling order."""
    return await notes.tree()


@router.get("/search", response_model=list[NoteHit], operation_id="searchNotes")
async def search(notes: Notes, q: str = Query(min_length=1, max_length=100)) -> list[NoteHit]:
    return await notes.search(q)


@router.get("/mentions", response_model=list[Mention], operation_id="noteMentions")
async def mentions(notes: Notes, q: str = Query(default="", max_length=60)) -> list[Mention]:
    """What an @ in the editor can link to: pages, to-dos, goals and people."""
    return await notes.mention_options(q)


@router.get("/templates", response_model=list[TemplateInfo], operation_id="noteTemplates")
async def templates() -> list[TemplateInfo]:
    return [
        TemplateInfo.model_validate({"key": k, "name": name})
        for k, (name, _md) in TEMPLATES.items()
    ]


@router.get("/linked", response_model=list[Backlink], operation_id="linkedNotes")
async def linked(notes: Notes, kind: LinkKind, id: UUID) -> list[Backlink]:
    """Pages that @-mention this page, to-do, goal or person."""
    return await notes.linked(kind, id)


@router.post(
    "",
    response_model=Page,
    status_code=status.HTTP_201_CREATED,
    operation_id="createPage",
    dependencies=WRITE,
)
async def create(body: PageCreate, notes: Notes) -> Page:
    return await notes.create(body)


@router.post(
    "/import", response_model=ImportSummary, operation_id="importNotion", dependencies=WRITE
)
async def import_notion(
    file: Annotated[UploadFile, File(description="Notion's 'Markdown & CSV' export zip")],
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    store: ImageStore = Depends(get_image_store),
) -> ImportSummary:
    data = await file.read(MAX_ZIP_BYTES + 1)
    return await NotionImporter(session, user.id, store).run(data)


@router.delete("/trash", operation_id="emptyTrash", dependencies=WRITE)
async def empty_trash(notes: Notes) -> dict[str, int]:
    return {"deleted": await notes.empty_trash()}


@router.get("/{page_id}", response_model=Page, operation_id="getPage")
async def get(page_id: UUID, notes: Notes) -> Page:
    return await notes.get(page_id)


@router.patch("/{page_id}", response_model=Page, operation_id="updatePage", dependencies=WRITE)
async def update(page_id: UUID, body: PageUpdate, notes: Notes) -> Page:
    return await notes.update(page_id, body)


@router.post(
    "/{page_id}/move", response_model=list[PageNode], operation_id="movePage", dependencies=WRITE
)
async def move(page_id: UUID, body: PageMove, notes: Notes) -> list[PageNode]:
    return await notes.move(page_id, body)


@router.post(
    "/{page_id}/trash",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="trashPage",
    dependencies=WRITE,
)
async def trash(page_id: UUID, notes: Notes) -> Response:
    await notes.trash(page_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{page_id}/restore",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="restorePage",
    dependencies=WRITE,
)
async def restore(page_id: UUID, notes: Notes) -> Response:
    await notes.restore(page_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete(
    "/{page_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deletePage",
    dependencies=WRITE,
)
async def delete(page_id: UUID, notes: Notes) -> Response:
    """Delete for good; only from the trash."""
    await notes.delete(page_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{page_id}/versions", response_model=list[Version], operation_id="pageVersions")
async def versions(page_id: UUID, notes: Notes) -> list[Version]:
    return await notes.versions(page_id)


@router.post(
    "/{page_id}/versions/{version_id}/restore",
    response_model=Page,
    operation_id="restorePageVersion",
    dependencies=WRITE,
)
async def restore_version(page_id: UUID, version_id: UUID, notes: Notes) -> Page:
    return await notes.restore_version(page_id, version_id)


@router.get(
    "/{page_id}/markdown",
    operation_id="exportPage",
    response_class=Response,
    responses={200: {"content": {"text/markdown": {}}}},
)
async def markdown(page_id: UUID, notes: Notes) -> Response:
    title, md = await notes.markdown(page_id)
    name = quote(f"{title}.md")
    return Response(
        md,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{name}"},
    )
