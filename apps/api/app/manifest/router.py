"""Manifestation (SPEC 3.18): /api/manifest."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

import app.manifest.hooks  # noqa: F401  (3-6-9 reminders, search)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.manifest.schemas import (
    Manifestation,
    ManifestationCreate,
    ManifestationOrder,
    ManifestationUpdate,
    ManifestDay,
    ManifestDayWrite,
    ManifestOverview,
)
from app.manifest.service import ManifestService
from app.profiles.deps import get_today

router = APIRouter(prefix="/api/manifest", tags=["manifest"])


def get_manifest(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
) -> ManifestService:
    return ManifestService(session, user.id, today)


Manifest = Annotated[ManifestService, Depends(get_manifest)]


@router.get("", response_model=ManifestOverview, operation_id="manifestOverview")
async def overview(manifest: Manifest) -> ManifestOverview:
    """Today's 3-6-9, the streak and the last 14 days."""
    return await manifest.overview()


@router.get("/days/{day}", response_model=ManifestDay, operation_id="manifestDay")
async def get_day(day: date, manifest: Manifest) -> ManifestDay:
    return await manifest.day(day)


@router.put(
    "/days/{day}", response_model=ManifestDay, operation_id="writeManifestDay", dependencies=WRITE
)
async def write_day(day: date, body: ManifestDayWrite, manifest: Manifest) -> ManifestDay:
    """Save today's line or written lines (only today can be written)."""
    return await manifest.write(day, body)


@router.get("/entries", response_model=list[Manifestation], operation_id="listManifestations")
async def entries(manifest: Manifest) -> list[Manifestation]:
    """Everything written, in my order; a new one goes on top."""
    return await manifest.entries()


@router.post(
    "/entries",
    response_model=Manifestation,
    status_code=status.HTTP_201_CREATED,
    operation_id="createManifestation",
    dependencies=WRITE,
)
async def create(body: ManifestationCreate, manifest: Manifest) -> Manifestation:
    return await manifest.create(body)


@router.put(
    "/entries/order",
    response_model=list[Manifestation],
    operation_id="orderManifestations",
    dependencies=WRITE,
)
async def order(body: ManifestationOrder, manifest: Manifest) -> list[Manifestation]:
    return await manifest.reorder(body.ids)


@router.patch(
    "/entries/{entry_id}",
    response_model=Manifestation,
    operation_id="updateManifestation",
    dependencies=WRITE,
)
async def update(entry_id: UUID, body: ManifestationUpdate, manifest: Manifest) -> Manifestation:
    """Edit it, or mark it as come true (or undo that)."""
    return await manifest.update(entry_id, body)


@router.delete(
    "/entries/{entry_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    operation_id="deleteManifestation",
    dependencies=WRITE,
)
async def delete(entry_id: UUID, manifest: Manifest) -> Response:
    await manifest.delete(entry_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
