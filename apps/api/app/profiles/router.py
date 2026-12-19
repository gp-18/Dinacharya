from fastapi import APIRouter, Depends

from app.core.auth import CurrentUser, get_current_user
from app.core.rate_limit import limit_writes
from app.profiles.repository import ProfileRepository, get_profile_repository
from app.profiles.schemas import Profile, ProfileSettings

router = APIRouter(prefix="/api/me", tags=["me"])


@router.get("", response_model=Profile, operation_id="getMe")
async def read_profile(
    user: CurrentUser = Depends(get_current_user),
    repo: ProfileRepository = Depends(get_profile_repository),
) -> Profile:
    """The signed-in user's profile, created with defaults on first use."""
    return await repo.get_or_create(user.id, user.name)


@router.put(
    "",
    response_model=Profile,
    operation_id="updateMe",
    dependencies=[Depends(limit_writes)],
)
async def update_profile(
    body: ProfileSettings,
    user: CurrentUser = Depends(get_current_user),
    repo: ProfileRepository = Depends(get_profile_repository),
) -> Profile:
    return await repo.save(user.id, body)
