from datetime import date, datetime
from zoneinfo import ZoneInfo

from fastapi import Depends

from app.core.auth import CurrentUser, get_current_user
from app.profiles.repository import ProfileRepository, get_profile_repository
from app.profiles.schemas import Profile


async def get_profile(
    user: CurrentUser = Depends(get_current_user),
    profiles: ProfileRepository = Depends(get_profile_repository),
) -> Profile:
    """The signed-in user's profile (created with defaults on first use)."""
    return await profiles.get_or_create(user.id, user.name)


async def get_today(profile: Profile = Depends(get_profile)) -> date:
    """Today's calendar date in the user's own time zone."""
    return datetime.now(ZoneInfo(profile.timezone)).date()


def start_date(profile: Profile, today: date) -> date:
    """The first day the user had the app: day 1 of the shloka and thought sequences.

    Never after today, so a clock or time-zone change can't lock today's shloka.
    """
    return min(profile.created_at.astimezone(ZoneInfo(profile.timezone)).date(), today)
