from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

import app.savings.hooks  # noqa: F401  (the Sunday-night reminder)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.profiles.deps import get_today
from app.savings.plan import WEEKS
from app.savings.schemas import SavingsChallenge, SavingsChallengeCreate, SavingsChallengeUpdate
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


@router.get("", response_model=list[SavingsChallenge], operation_id="listSavingsChallenges")
async def list_challenges(savings: Savings) -> list[SavingsChallenge]:
    """Every challenge, newest first, with its 52 weeks and where it stands today."""
    return await savings.list()


@router.post(
    "",
    response_model=SavingsChallenge,
    status_code=status.HTTP_201_CREATED,
    operation_id="createSavingsChallenge",
    dependencies=WRITE,
)
async def create(body: SavingsChallengeCreate, savings: Savings) -> SavingsChallenge:
    return await savings.create(body)


@router.patch(
    "/{challenge_id}",
    response_model=SavingsChallenge,
    operation_id="renameSavingsChallenge",
    dependencies=WRITE,
)
async def rename(
    challenge_id: UUID, body: SavingsChallengeUpdate, savings: Savings
) -> SavingsChallenge:
    return await savings.rename(challenge_id, body)


@router.delete(
    "/{challenge_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteSavingsChallenge",
    dependencies=WRITE,
)
async def delete(challenge_id: UUID, savings: Savings) -> Response:
    await savings.delete(challenge_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put(
    "/{challenge_id}/weeks/{week}",
    response_model=SavingsChallenge,
    operation_id="markSavingsWeek",
    dependencies=WRITE,
)
async def mark(challenge_id: UUID, week: WeekPath, savings: Savings) -> SavingsChallenge:
    """Tick a week's box. Safe to repeat."""
    return await savings.mark(challenge_id, week)


@router.delete(
    "/{challenge_id}/weeks/{week}",
    response_model=SavingsChallenge,
    operation_id="unmarkSavingsWeek",
    dependencies=WRITE,
)
async def unmark(challenge_id: UUID, week: WeekPath, savings: Savings) -> SavingsChallenge:
    """Untick a week's box. Safe to repeat."""
    return await savings.unmark(challenge_id, week)
