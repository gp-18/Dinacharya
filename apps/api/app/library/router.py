from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

import app.library.hooks  # noqa: F401  (Progress)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.library.schemas import (
    Book,
    BookCreate,
    BookOrder,
    BookUpdate,
    LearningCreate,
    LibraryBoard,
    PagesLog,
)
from app.library.service import LibraryService
from app.profiles.deps import get_profile, get_today
from app.profiles.schemas import Profile

router = APIRouter(prefix="/api/library", tags=["library"])


def get_library(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
    profile: Profile = Depends(get_profile),
) -> LibraryService:
    return LibraryService(session, user.id, today, profile.targets)


Library = Annotated[LibraryService, Depends(get_library)]
NO_CONTENT = status.HTTP_204_NO_CONTENT


@router.get("", response_model=LibraryBoard, operation_id="libraryBoard")
async def board(library: Library) -> LibraryBoard:
    """Reading now, up next, finished, pages today, the learning log and its heatmap."""
    return await library.board()


@router.post(
    "/books",
    response_model=Book,
    status_code=status.HTTP_201_CREATED,
    operation_id="addBook",
    dependencies=WRITE,
)
async def add_book(body: BookCreate, library: Library) -> Book:
    return await library.add_book(body)


@router.put(
    "/books/order", response_model=LibraryBoard, operation_id="orderBooks", dependencies=WRITE
)
async def order(body: BookOrder, library: Library) -> LibraryBoard:
    """The up-next shelf, in the order given."""
    return await library.order(body.ids)


@router.patch(
    "/books/{book_id}", response_model=Book, operation_id="updateBook", dependencies=WRITE
)
async def update_book(book_id: UUID, body: BookUpdate, library: Library) -> Book:
    return await library.update_book(book_id, body)


@router.post(
    "/books/{book_id}/log", response_model=Book, operation_id="logPages", dependencies=WRITE
)
async def log_pages(book_id: UUID, body: PagesLog, library: Library) -> Book:
    """Move the bookmark; pages read today tick habits set to "reading"."""
    return await library.log_pages(book_id, body)


@router.delete(
    "/books/{book_id}", status_code=NO_CONTENT, operation_id="deleteBook", dependencies=WRITE
)
async def delete_book(book_id: UUID, library: Library) -> Response:
    await library.delete_book(book_id)
    return Response(status_code=NO_CONTENT)


@router.post(
    "/learning", response_model=LibraryBoard, operation_id="addLearning", dependencies=WRITE
)
async def add_learning(body: LearningCreate, library: Library) -> LibraryBoard:
    """A topic name you haven't used before starts a new topic."""
    return await library.add_learning(body)


@router.delete(
    "/learning/{log_id}", status_code=NO_CONTENT, operation_id="deleteLearning", dependencies=WRITE
)
async def delete_learning(log_id: UUID, library: Library) -> Response:
    await library.delete_learning(log_id)
    return Response(status_code=NO_CONTENT)
