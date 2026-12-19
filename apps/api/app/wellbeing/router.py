from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

import app.wellbeing.hooks  # noqa: F401  (reminders, progress)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.profiles.deps import get_profile, get_today
from app.profiles.schemas import Profile
from app.wellbeing.schemas import (
    Done,
    HealthDay,
    HealthLogWrite,
    MealWeek,
    MealWrite,
    SelfCareCreate,
    SelfCareUpdate,
    WorkoutWrite,
)
from app.wellbeing.service import HealthService

router = APIRouter(prefix="/api/health", tags=["health"])


def get_health(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
    profile: Profile = Depends(get_profile),
) -> HealthService:
    return HealthService(session, user.id, today, profile.targets)


Health = Annotated[HealthService, Depends(get_health)]


@router.get("/day/{day}", response_model=HealthDay, operation_id="healthDay")
async def get_day(day: date, health: Health) -> HealthDay:
    return await health.day(day)


@router.put(
    "/day/{day}", response_model=HealthDay, operation_id="writeHealthDay", dependencies=WRITE
)
async def write_day(day: date, body: HealthLogWrite, health: Health) -> HealthDay:
    """Water, steps, sleep or energy; send only what changed."""
    return await health.write_log(day, body)


@router.put(
    "/workout/{day}", response_model=HealthDay, operation_id="writeWorkout", dependencies=WRITE
)
async def write_workout(day: date, body: WorkoutWrite, health: Health) -> HealthDay:
    return await health.write_workout(day, body)


@router.post("/self-care", response_model=HealthDay, operation_id="addSelfCare", dependencies=WRITE)
async def add_item(body: SelfCareCreate, health: Health) -> HealthDay:
    return await health.add_item(body.name)


@router.patch(
    "/self-care/{item_id}",
    response_model=HealthDay,
    operation_id="updateSelfCare",
    dependencies=WRITE,
)
async def update_item(item_id: UUID, body: SelfCareUpdate, health: Health) -> HealthDay:
    return await health.update_item(item_id, body)


@router.delete(
    "/self-care/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteSelfCare",
    dependencies=WRITE,
)
async def delete_item(item_id: UUID, health: Health) -> Response:
    await health.delete_item(item_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put(
    "/self-care/{item_id}/day/{day}",
    response_model=HealthDay,
    operation_id="tickSelfCare",
    dependencies=WRITE,
)
async def tick_item(item_id: UUID, day: date, body: Done, health: Health) -> HealthDay:
    return await health.tick_item(item_id, day, body.done)


@router.get("/meals", response_model=MealWeek, operation_id="mealWeek")
async def meals(week: date, health: Health) -> MealWeek:
    """The week's plan (any day of the week works) and its groceries."""
    return await health.meals(week)


@router.put("/meals", response_model=MealWeek, operation_id="writeMeal", dependencies=WRITE)
async def write_meal(body: MealWrite, health: Health) -> MealWeek:
    return await health.write_meal(body)
