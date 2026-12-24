from fastapi import APIRouter, Depends

from app.core.auth import CurrentUser, get_current_user
from app.core.rate_limit import WRITE
from app.profiles.places import nearest
from app.profiles.repository import ProfileRepository, get_profile_repository
from app.profiles.schemas import LocationUpdate, Profile, ProfileSettings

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
    dependencies=WRITE,  # also drops cached summaries: Today shows the city
)
async def update_profile(
    body: ProfileSettings,
    user: CurrentUser = Depends(get_current_user),
    repo: ProfileRepository = Depends(get_profile_repository),
) -> Profile:
    return await repo.save(user.id, body)


@router.post(
    "/location",
    response_model=Profile,
    operation_id="updateMyLocation",
    dependencies=WRITE,  # also drops cached summaries: Today shows the city
)
async def update_location(
    body: LocationUpdate,
    user: CurrentUser = Depends(get_current_user),
    repo: ProfileRepository = Depends(get_profile_repository),
) -> Profile:
    """Move weather, sunrise and reminders to where the phone is now (opt-in, per device)."""
    current = await repo.get_or_create(user.id, user.name)
    place = nearest(body.lat, body.lng)
    settings = ProfileSettings.model_validate(
        current.model_dump(include=set(ProfileSettings.model_fields))
    )
    moved = settings.model_copy(
        update={
            "city": place.name,
            "lat": round(body.lat, 4),
            "lng": round(body.lng, 4),
            "timezone": body.timezone or settings.timezone,
        }
    )
    return await repo.save(user.id, moved)
