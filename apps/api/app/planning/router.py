from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.planning.patterns import patterns as find_patterns
from app.planning.schemas import (
    CloseDay,
    CloseDayResult,
    CloseDaySave,
    DayPlanDraft,
    DayPlanResult,
    DayPlanSave,
    Insights,
    Patterns,
    WeekCarry,
    WeekCarryResult,
    WeekPlanDraft,
    WeekPlanSave,
)
from app.planning.service import PlanningService
from app.profiles.deps import get_profile, get_today
from app.profiles.schemas import Profile

router = APIRouter(prefix="/api/plan", tags=["planning"])


def get_planning(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
    profile: Profile = Depends(get_profile),
) -> PlanningService:
    return PlanningService(session, user.id, today, profile)


Planning = Annotated[PlanningService, Depends(get_planning)]


@router.get("/day/{day}", response_model=DayPlanDraft, operation_id="dayPlan")
async def day_plan(day: date, planning: Planning) -> DayPlanDraft:
    """Plan my day: candidates to star, free time and the capacity check."""
    return await planning.day_draft(day)


@router.put(
    "/day/{day}", response_model=DayPlanResult, operation_id="saveDayPlan", dependencies=WRITE
)
async def save_day_plan(day: date, body: DayPlanSave, planning: Planning) -> DayPlanResult:
    """Star the top three, move the rest to tomorrow and fit what's kept into free time."""
    return await planning.save_day(day, body)


@router.get("/insights", response_model=Insights, operation_id="planInsights")
async def insights(planning: Planning) -> Insights:
    """Estimate vs actual by area and best focus hours, over the last 4 weeks."""
    return await planning.insights()


@router.get("/patterns", response_model=Patterns, operation_id="planPatterns")
async def patterns(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    profile: Profile = Depends(get_profile),
    today: date = Depends(get_today),
) -> Patterns:
    """How days differ with enough sleep, a workout or an hour of focus (last 8 weeks)."""
    return await find_patterns(session, user.id, today, profile)


@router.get("/close/{day}", response_model=CloseDay, operation_id="closeDay")
async def close_day(day: date, planning: Planning) -> CloseDay:
    return await planning.close_draft(day)


@router.post(
    "/close/{day}", response_model=CloseDayResult, operation_id="saveCloseDay", dependencies=WRITE
)
async def save_close_day(day: date, body: CloseDaySave, planning: Planning) -> CloseDayResult:
    """Move the chosen unfinished to-dos to tomorrow."""
    return await planning.close(day, body)


@router.get("/week", response_model=WeekPlanDraft, operation_id="weekPlan")
async def week_plan(
    planning: Planning,
    start: date | None = Query(
        default=None, description="Any day of the week; defaults to the next week"
    ),
) -> WeekPlanDraft:
    """Weekly planning: last week's review and suggested targets for the week."""
    return await planning.week_draft(start or planning.default_week())


@router.put("/week", response_model=WeekPlanDraft, operation_id="saveWeekPlan", dependencies=WRITE)
async def save_week_plan(
    body: WeekPlanSave,
    planning: Planning,
    start: date | None = Query(default=None),
) -> WeekPlanDraft:
    """Lock in the week: targets spread over the days that are on."""
    return await planning.save_week(start or planning.default_week(), body)


@router.post(
    "/week/carry", response_model=WeekCarryResult, operation_id="carryIntoWeek", dependencies=WRITE
)
async def carry_into_week(
    body: WeekCarry,
    planning: Planning,
    start: date | None = Query(default=None),
) -> WeekCarryResult:
    """Move unfinished own to-dos into the week, each onto its emptiest day."""
    return await planning.carry(start or planning.default_week(), body)
