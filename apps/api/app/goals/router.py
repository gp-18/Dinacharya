from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status

from app.core.errors import invalid
from app.core.rate_limit import WRITE
from app.goals.plan import PlanService, get_plan_service
from app.goals.schemas import (
    Breakdown,
    CarryRequest,
    Goal,
    GoalCreate,
    GoalUpdate,
    LogCreate,
    MonthPlan,
    StepCreate,
    StepUpdate,
    TargetEdit,
    WeekAmount,
)
from app.goals.service import GoalService, get_goal_service
from app.goals.tree import month_plan

router = APIRouter(prefix="/api/goals", tags=["goals"])

MAX_RANGE_DAYS = 400


@router.get("", response_model=list[Goal], operation_id="listGoals")
async def list_goals(
    start: date | None = Query(default=None, description="Defaults to today"),
    end: date | None = Query(default=None, description="Defaults to start"),
    goals: GoalService = Depends(get_goal_service),
) -> list[Goal]:
    """Goals whose month, week or day overlaps the range."""
    start = start or goals.today
    end = end or start
    if end < start or (end - start).days > MAX_RANGE_DAYS:
        raise invalid(f"end must be on or after start, at most {MAX_RANGE_DAYS} days later")
    return await goals.in_range(start, end)


@router.post(
    "",
    response_model=Goal,
    status_code=status.HTTP_201_CREATED,
    operation_id="createGoal",
    dependencies=WRITE,
)
async def create_goal(body: GoalCreate, goals: GoalService = Depends(get_goal_service)) -> Goal:
    return await goals.create(body)


@router.get("/month", response_model=MonthPlan, operation_id="getGoalMonth")
async def get_month(
    month: date | None = Query(
        default=None, description="Any day in the month. Default: the month whose plan has today"
    ),
    goals: GoalService = Depends(get_goal_service),
) -> MonthPlan:
    """A month's goals with its weeks and days: the tree on Plans."""
    return await month_plan(goals, month)


@router.get("/{goal_id}", response_model=Goal, operation_id="getGoal")
async def get_goal(goal_id: UUID, goals: GoalService = Depends(get_goal_service)) -> Goal:
    return await goals.get(goal_id)


@router.patch("/{goal_id}", response_model=Goal, operation_id="updateGoal", dependencies=WRITE)
async def update_goal(
    goal_id: UUID, body: GoalUpdate, goals: GoalService = Depends(get_goal_service)
) -> Goal:
    return await goals.update(goal_id, body)


@router.delete(
    "/{goal_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteGoal",
    dependencies=WRITE,
)
async def delete_goal(goal_id: UUID, goals: GoalService = Depends(get_goal_service)) -> Response:
    await goals.delete(goal_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{goal_id}/logs", response_model=Goal, operation_id="logGoalProgress", dependencies=WRITE
)
async def log_progress(
    goal_id: UUID, body: LogCreate, goals: GoalService = Depends(get_goal_service)
) -> Goal:
    """Record an amount done towards a target goal (e.g. 2 hours)."""
    return await goals.add_log(goal_id, body)


@router.post(
    "/{goal_id}/steps", response_model=Goal, operation_id="addGoalStep", dependencies=WRITE
)
async def add_step(
    goal_id: UUID, body: StepCreate, goals: GoalService = Depends(get_goal_service)
) -> Goal:
    return await goals.add_step(goal_id, body)


@router.patch(
    "/{goal_id}/steps/{step_id}",
    response_model=Goal,
    operation_id="updateGoalStep",
    dependencies=WRITE,
)
async def update_step(
    goal_id: UUID, step_id: UUID, body: StepUpdate, goals: GoalService = Depends(get_goal_service)
) -> Goal:
    return await goals.update_step(goal_id, step_id, body)


@router.delete(
    "/{goal_id}/steps/{step_id}",
    response_model=Goal,
    operation_id="deleteGoalStep",
    dependencies=WRITE,
)
async def delete_step(
    goal_id: UUID, step_id: UUID, goals: GoalService = Depends(get_goal_service)
) -> Goal:
    return await goals.delete_step(goal_id, step_id)


@router.post(
    "/carry",
    response_model=list[Goal],
    status_code=status.HTTP_201_CREATED,
    operation_id="carryGoals",
    dependencies=WRITE,
)
async def carry_goals(
    body: CarryRequest, plans: PlanService = Depends(get_plan_service)
) -> list[Goal]:
    """Copy a period's unfinished goals into the next period with what's left to do."""
    return await plans.carry(body)


@router.get("/{goal_id}/breakdown", response_model=Breakdown, operation_id="getGoalBreakdown")
async def get_breakdown(goal_id: UUID, plans: PlanService = Depends(get_plan_service)) -> Breakdown:
    """Weeks, days and the planned-vs-actual line for a goal with a number target."""
    return await plans.breakdown(goal_id)


@router.put(
    "/{goal_id}/targets",
    response_model=Breakdown,
    operation_id="setGoalTarget",
    dependencies=WRITE,
)
async def set_target(
    goal_id: UUID, body: TargetEdit, plans: PlanService = Depends(get_plan_service)
) -> Breakdown:
    return await plans.edit_target(goal_id, body)


@router.put(
    "/{goal_id}/week", response_model=Breakdown, operation_id="setGoalWeek", dependencies=WRITE
)
async def set_week(
    goal_id: UUID, body: WeekAmount, plans: PlanService = Depends(get_plan_service)
) -> Breakdown:
    """How much of a number goal to do in a week."""
    return await plans.set_week(goal_id, body.date, body.value)


@router.post(
    "/{goal_id}/replan", response_model=Breakdown, operation_id="replanGoal", dependencies=WRITE
)
async def replan(goal_id: UUID, plans: PlanService = Depends(get_plan_service)) -> Breakdown:
    """Spread any shortfall over the working days left."""
    return await plans.replan(goal_id)
