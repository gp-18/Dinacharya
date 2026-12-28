from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

import app.routines.hooks  # noqa: F401  (the routine reminder)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.routines.schemas import Routine, RoutineSave
from app.routines.service import RoutineService

router = APIRouter(prefix="/api/routines", tags=["habits"])


def get_routines(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> RoutineService:
    return RoutineService(session, user.id)


Routines = Annotated[RoutineService, Depends(get_routines)]


@router.get("", response_model=list[Routine], operation_id="listRoutines")
async def routines(service: Routines) -> list[Routine]:
    """Habits grouped into checklists; the habits themselves come from /api/habits."""
    return await service.all()


@router.post(
    "",
    response_model=list[Routine],
    status_code=status.HTTP_201_CREATED,
    operation_id="createRoutine",
    dependencies=WRITE,
)
async def create(body: RoutineSave, service: Routines) -> list[Routine]:
    return await service.create(body)


@router.put(
    "/{routine_id}",
    response_model=list[Routine],
    operation_id="saveRoutine",
    dependencies=WRITE,
)
async def save(routine_id: UUID, body: RoutineSave, service: Routines) -> list[Routine]:
    return await service.save(routine_id, body)


@router.delete(
    "/{routine_id}",
    response_model=list[Routine],
    operation_id="deleteRoutine",
    dependencies=WRITE,
)
async def delete(routine_id: UUID, service: Routines) -> list[Routine]:
    """Remove the routine; its habits stay."""
    return await service.delete(routine_id)
