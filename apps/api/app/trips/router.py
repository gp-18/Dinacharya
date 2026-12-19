from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import nulls_last
from sqlalchemy.ext.asyncio import AsyncSession

import app.trips.hooks  # noqa: F401  (Coming up)
from app.core.auth import CurrentUser, get_current_user
from app.core.crud import Owned
from app.core.db import get_session
from app.core.errors import invalid
from app.core.rate_limit import WRITE
from app.trips.models import TripRow
from app.trips.schemas import Trip, TripCreate, TripUpdate

router = APIRouter(prefix="/api/trips", tags=["trips"])

NOT_NULL = {"title", "scene", "packing"}


def get_trips(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> Owned[TripRow]:
    return Owned(session, user.id, TripRow, "Trip")


@router.get("", response_model=list[Trip], operation_id="listTrips")
async def list_trips(trips: Owned[TripRow] = Depends(get_trips)) -> list[Trip]:
    """Dated trips soonest first, then ideas without dates."""
    rows = await trips.all(order_by=[nulls_last(TripRow.start_date.asc())])
    return [Trip.model_validate(r) for r in rows]


@router.post(
    "",
    response_model=Trip,
    status_code=status.HTTP_201_CREATED,
    operation_id="createTrip",
    dependencies=WRITE,
)
async def create_trip(body: TripCreate, trips: Owned[TripRow] = Depends(get_trips)) -> Trip:
    return Trip.model_validate(await trips.add(**body.model_dump()))


@router.patch("/{trip_id}", response_model=Trip, operation_id="updateTrip", dependencies=WRITE)
async def update_trip(
    trip_id: UUID, body: TripUpdate, trips: Owned[TripRow] = Depends(get_trips)
) -> Trip:
    changes: dict[str, Any] = body.model_dump(exclude_unset=True)
    return Trip.model_validate(await trips.patch(trip_id, changes, NOT_NULL, _check_dates))


def _check_dates(row: TripRow) -> None:
    if row.start_date and row.end_date and row.end_date < row.start_date:
        raise invalid("A trip can't end before it starts")


@router.delete(
    "/{trip_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteTrip",
    dependencies=WRITE,
)
async def delete_trip(trip_id: UUID, trips: Owned[TripRow] = Depends(get_trips)) -> Response:
    await trips.delete(trip_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
