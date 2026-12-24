from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

import app.savings.hooks  # noqa: F401  (the Sunday-night reminder)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.profiles.deps import get_today
from app.savings.plan import WEEKS
from app.savings.schemas import SavingsChallenge, SavingsStart
from app.savings.service import SavingsService

router = APIRouter(prefix="/api/savings", tags=["savings"])


def get_savings(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
) -> SavingsService:
    return SavingsService(session, user.id, today)


Savings = Annotated[SavingsService, Depends(get_savings)]
WeekPath = Annotated[int, Path(ge=1, le=WEEKS)]


@router.get("", response_model=SavingsChallenge | None, operation_id="getSavingsChallenge")
async def current(savings: Savings) -> SavingsChallenge | None:
    """The challenge with its 52 weeks and where it stands today; null before it starts."""
    return await savings.current()


@router.post(
    "",
    response_model=SavingsChallenge,
    status_code=status.HTTP_201_CREATED,
    operation_id="startSavingsChallenge",
    dependencies=WRITE,
)
async def start(body: SavingsStart, savings: Savings) -> SavingsChallenge:
    return await savings.start(body)


@router.delete(
    "",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="resetSavingsChallenge",
    dependencies=WRITE,
)
async def reset(savings: Savings) -> Response:
    await savings.reset()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put(
    "/weeks/{week}",
    response_model=SavingsChallenge,
    operation_id="markSavingsWeek",
    dependencies=WRITE,
)
async def mark(week: WeekPath, savings: Savings) -> SavingsChallenge:
    """Tick a week's box. Safe to repeat."""
    return await savings.mark(week)


@router.delete(
    "/weeks/{week}",
    response_model=SavingsChallenge,
    operation_id="unmarkSavingsWeek",
    dependencies=WRITE,
)
async def unmark(week: WeekPath, savings: Savings) -> SavingsChallenge:
    """Untick a week's box. Safe to repeat."""
    return await savings.unmark(week)
