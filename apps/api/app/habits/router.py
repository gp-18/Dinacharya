from datetime import date
from typing import Annotated
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

import app.habits.hooks  # noqa: F401  (reminders, progress, quick add)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.habits.schemas import (
    CheckIn,
    FreezeDay,
    Habit,
    HabitBoard,
    HabitCreate,
    HabitHistory,
    HabitImportResult,
    HabitOrder,
    HabitUpdate,
    ReminderSuggestion,
    SkipDay,
)
from app.habits.service import IMPORT_MAX_BYTES, HabitService
from app.profiles.deps import get_profile, get_today
from app.profiles.schemas import Profile

router = APIRouter(prefix="/api/habits", tags=["habits"])


def get_habits(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
) -> HabitService:
    return HabitService(session, user.id, today)


Habits = Annotated[HabitService, Depends(get_habits)]


@router.get("", response_model=HabitBoard, operation_id="habitBoard")
async def board(habits: Habits, archived: bool = False) -> HabitBoard:
    """Every habit with streaks, this week's check-ins and today's count."""
    return await habits.board(include_archived=archived)


@router.get(
    "/suggestions", response_model=list[ReminderSuggestion], operation_id="habitSuggestions"
)
async def suggestions(
    habits: Habits, profile: Profile = Depends(get_profile)
) -> list[ReminderSuggestion]:
    """Reminder times to suggest: when each habit is usually done (5+ check-ins in 4 weeks)."""
    return await habits.suggestions(ZoneInfo(profile.timezone))


@router.post(
    "",
    response_model=Habit,
    status_code=status.HTTP_201_CREATED,
    operation_id="createHabit",
    dependencies=WRITE,
)
async def create(body: HabitCreate, habits: Habits) -> Habit:
    return await habits.create(body)


@router.put("/order", response_model=HabitBoard, operation_id="orderHabits", dependencies=WRITE)
async def order(body: HabitOrder, habits: Habits) -> HabitBoard:
    return await habits.reorder(body.ids)


@router.post(
    "/import", response_model=HabitImportResult, operation_id="importHabits", dependencies=WRITE
)
async def import_csv(file: Annotated[UploadFile, File()], habits: Habits) -> HabitImportResult:
    return await habits.import_csv(await file.read(IMPORT_MAX_BYTES + 1))


@router.get("/{habit_id}/history", response_model=HabitHistory, operation_id="habitHistory")
async def history(habit_id: UUID, habits: Habits) -> HabitHistory:
    """The 12-week heatmap."""
    return await habits.history(habit_id)


@router.patch("/{habit_id}", response_model=Habit, operation_id="updateHabit", dependencies=WRITE)
async def update(habit_id: UUID, body: HabitUpdate, habits: Habits) -> Habit:
    return await habits.update(habit_id, body)


@router.delete(
    "/{habit_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteHabit",
    dependencies=WRITE,
)
async def delete(habit_id: UUID, habits: Habits) -> Response:
    await habits.delete(habit_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put(
    "/{habit_id}/check", response_model=Habit, operation_id="checkInHabit", dependencies=WRITE
)
async def check_in(habit_id: UUID, body: CheckIn, habits: Habits) -> Habit:
    """Set a day's count; 0 undoes the check-in."""
    return await habits.check_in(habit_id, body)


@router.post(
    "/{habit_id}/freeze", response_model=Habit, operation_id="freezeHabit", dependencies=WRITE
)
async def freeze(habit_id: UUID, body: FreezeDay, habits: Habits) -> Habit:
    return await habits.freeze(habit_id, body.date)


@router.post("/{habit_id}/skip", response_model=Habit, operation_id="skipHabit", dependencies=WRITE)
async def skip(habit_id: UUID, body: SkipDay, habits: Habits) -> Habit:
    """Plan a day off: the streak pauses instead of breaking, and no reminder that day."""
    return await habits.skip(habit_id, body.date)


@router.delete(
    "/{habit_id}/skip/{day}", response_model=Habit, operation_id="unskipHabit", dependencies=WRITE
)
async def unskip(habit_id: UUID, day: date, habits: Habits) -> Habit:
    return await habits.unskip(habit_id, day)
