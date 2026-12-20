from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

import app.prep.hooks  # noqa: F401  (Needs attention, calendar, Progress)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.core.schemas import Schema
from app.prep.schemas import (
    MockCreate,
    MockInterview,
    PrepBoard,
    PrepImportResult,
    PrepItem,
    PrepItemCreate,
    PrepItemUpdate,
    ReviewResult,
)
from app.prep.service import IMPORT_MAX_BYTES, PrepService
from app.profiles.deps import get_profile, get_today
from app.profiles.schemas import Profile

router = APIRouter(prefix="/api/prep", tags=["prep"])


def get_prep(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
    profile: Profile = Depends(get_profile),
) -> PrepService:
    return PrepService(session, user.id, today, profile.targets)


Prep = Annotated[PrepService, Depends(get_prep)]


class NotePage(Schema):
    page_id: UUID


def no_content() -> Response:
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("", response_model=PrepBoard, operation_id="prepBoard")
async def board(prep: Prep) -> PrepBoard:
    """Tracks, patterns, revisions due, today's prep, every item and recent mocks."""
    return await prep.board()


@router.post("/starter", response_model=PrepBoard, operation_id="prepStarter", dependencies=WRITE)
async def starter(prep: Prep) -> PrepBoard:
    """Fill empty system design, core CS, LLD and Python OOP tracks with starter topics."""
    return await prep.starter()


@router.post(
    "/import", response_model=PrepImportResult, operation_id="importPrep", dependencies=WRITE
)
async def import_csv(file: Annotated[UploadFile, File()], prep: Prep) -> PrepImportResult:
    """A DSA problem list as CSV: title, pattern, link, difficulty."""
    return await prep.import_csv(await file.read(IMPORT_MAX_BYTES + 1))


@router.post(
    "/items",
    response_model=PrepItem,
    status_code=status.HTTP_201_CREATED,
    operation_id="createPrepItem",
    dependencies=WRITE,
)
async def create(body: PrepItemCreate, prep: Prep) -> PrepItem:
    return await prep.create(body)


@router.patch(
    "/items/{item_id}", response_model=PrepItem, operation_id="updatePrepItem", dependencies=WRITE
)
async def update(item_id: UUID, body: PrepItemUpdate, prep: Prep) -> PrepItem:
    """Marking a DSA problem done records today and schedules its first revision."""
    return await prep.update(item_id, body)


@router.delete(
    "/items/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deletePrepItem",
    dependencies=WRITE,
)
async def delete(item_id: UUID, prep: Prep) -> Response:
    await prep.delete(item_id)
    return no_content()


@router.post(
    "/items/{item_id}/review",
    response_model=PrepBoard,
    operation_id="reviewPrepItem",
    dependencies=WRITE,
)
async def review(item_id: UUID, body: ReviewResult, prep: Prep) -> PrepBoard:
    """Solved it: on to the next round. Struggled: back in 1 day."""
    return await prep.review(item_id, body)


@router.post(
    "/items/{item_id}/note", response_model=NotePage, operation_id="prepNote", dependencies=WRITE
)
async def note(item_id: UUID, prep: Prep) -> NotePage:
    """The topic's Notes page (made on first use)."""
    return NotePage(page_id=await prep.note(item_id))


@router.post(
    "/mocks",
    response_model=MockInterview,
    status_code=status.HTTP_201_CREATED,
    operation_id="addMockInterview",
    dependencies=WRITE,
)
async def add_mock(body: MockCreate, prep: Prep) -> MockInterview:
    return await prep.add_mock(body)


@router.delete(
    "/mocks/{mock_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteMockInterview",
    dependencies=WRITE,
)
async def delete_mock(mock_id: UUID, prep: Prep) -> Response:
    await prep.delete_mock(mock_id)
    return no_content()
