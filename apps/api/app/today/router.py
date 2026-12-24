from datetime import date, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.cache import cached
from app.core.db import get_session
from app.core.redis import get_redis
from app.prep.service import readiness
from app.profiles.deps import get_profile, get_today, start_date
from app.profiles.schemas import Profile
from app.today.attention import collect
from app.today.coming import HORIZON_DAYS
from app.today.coming import collect as collect_coming
from app.today.schemas import Countdown, Sun, Thought, TodaySummary, Weather
from app.today.sun import sun_times
from app.today.thoughts import thought_for
from app.today.weather import WeatherSource, get_weather_source, todays_weather

router = APIRouter(prefix="/api/today", tags=["today"])

THOUGHT_DAYS = 5


@router.get("", response_model=TodaySummary, operation_id="getToday")
async def get_today_summary(
    user: CurrentUser = Depends(get_current_user),
    profile: Profile = Depends(get_profile),
    today: date = Depends(get_today),
    session: AsyncSession = Depends(get_session),
    redis: Redis | None = Depends(get_redis),
) -> TodaySummary:
    """Everything on Today that isn't goals or to-dos. Cached per user and day."""

    async def compute() -> TodaySummary:
        first = start_date(profile, today)
        times = sun_times(today, profile.lat, profile.lng, ZoneInfo(profile.timezone))
        days = [today - timedelta(days=i) for i in range(THOUGHT_DAYS)]
        return TodaySummary(
            date=today,
            city=profile.city,
            sun=Sun(
                sunrise=times.sunrise.time().replace(microsecond=0) if times.sunrise else None,
                sunset=times.sunset.time().replace(microsecond=0) if times.sunset else None,
            ),
            thoughts=[
                Thought(date=d, text=text, note=note)
                for d in days
                if d >= first
                for text, note in [thought_for(d, first)]
            ],
            countdown=Countdown(
                target_date=profile.apply_target_date,
                days_left=max(0, (profile.apply_target_date - today).days),
                readiness=await readiness(session, user.id),
            ),
            attention=await collect(session, user.id, today),
            coming=await collect_coming(
                session, user.id, today, today + timedelta(days=HORIZON_DAYS)
            ),
        )

    return await cached(redis, user.id, f"today:{today}", TodaySummary, compute)


@router.get("/weather", response_model=Weather | None, operation_id="getTodayWeather")
async def get_weather(
    profile: Profile = Depends(get_profile),
    today: date = Depends(get_today),
    redis: Redis | None = Depends(get_redis),
    source: WeatherSource = Depends(get_weather_source),
) -> Weather | None:
    """Now, min and max in the profile's city; null when the weather service can't be reached."""
    return await todays_weather(source, redis, profile.lat, profile.lng, profile.timezone, today)
