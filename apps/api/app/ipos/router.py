from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

import app.ipos.hooks  # noqa: F401  (closing, allotment and listing-day reminders)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.ipos.schemas import IpoApplication, IpoApplicationCreate, IpoApplicationUpdate, IpoFeed
from app.ipos.service import ApplicationService, FeedService
from app.ipos.update import Get, download
from app.profiles.deps import get_today

router = APIRouter(prefix="/api/ipos", tags=["ipos"])


def get_downloader() -> Get:
    """The page fetcher; tests swap in saved pages."""
    return download


def get_feed(
    _user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> FeedService:
    return FeedService(session)


def get_applications(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
) -> ApplicationService:
    return ApplicationService(session, user.id, today)


Feed = Annotated[FeedService, Depends(get_feed)]
Applications = Annotated[ApplicationService, Depends(get_applications)]


@router.get("", response_model=IpoFeed, operation_id="getIpoFeed")
async def feed(service: Feed) -> IpoFeed:
    """Current and recent IPOs with each site's GMP, as of the last update."""
    return await service.read()


@router.post("/refresh", response_model=IpoFeed, operation_id="refreshIpoFeed", dependencies=WRITE)
async def refresh(service: Feed, get: Get = Depends(get_downloader)) -> IpoFeed:
    """Fetch the sites now, unless the last update is under 30 minutes old."""
    return await service.refresh(get)


@router.get(
    "/applications", response_model=list[IpoApplication], operation_id="listIpoApplications"
)
async def applications(service: Applications) -> list[IpoApplication]:
    return await service.list()


@router.post(
    "/applications",
    response_model=IpoApplication,
    status_code=status.HTTP_201_CREATED,
    operation_id="createIpoApplication",
    dependencies=WRITE,
)
async def apply(body: IpoApplicationCreate, service: Applications) -> IpoApplication:
    """Mark an IPO as applied for, at its IPO price."""
    return await service.create(body)


@router.patch(
    "/applications/{application_id}",
    response_model=IpoApplication,
    operation_id="updateIpoApplication",
    dependencies=WRITE,
)
async def change(
    application_id: UUID, body: IpoApplicationUpdate, service: Applications
) -> IpoApplication:
    """Allotment result, listing-day opening price, or the sale."""
    return await service.change(application_id, body)


@router.delete(
    "/applications/{application_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteIpoApplication",
    dependencies=WRITE,
)
async def remove(application_id: UUID, service: Applications) -> Response:
    await service.delete(application_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
