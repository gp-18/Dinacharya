from datetime import date, datetime
from zoneinfo import ZoneInfo

from fastapi import Depends

from app.core.auth import CurrentUser, get_current_user
from app.profiles.repository import ProfileRepository, get_profile_repository


async def get_today(
    user: CurrentUser = Depends(get_current_user),
    profiles: ProfileRepository = Depends(get_profile_repository),
) -> date:
    """Today's calendar date in the user's own time zone."""
    profile = await profiles.get_or_create(user.id)
    return datetime.now(ZoneInfo(profile.timezone)).date()
