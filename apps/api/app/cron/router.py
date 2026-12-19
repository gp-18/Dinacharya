"""Scheduled jobs, called by Supabase pg_cron every 5 minutes (supabase/cron.sql)."""

import datetime as dt
import hmac
import logging
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, HTTPException, status
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

import app.reminders.sources  # noqa: F401  (registers the built-in sources)
from app.core.config import get_settings
from app.core.db import get_session
from app.core.redis import get_redis
from app.core.schemas import Schema
from app.profiles.models import ProfileRow
from app.push.sender import PushSender, get_push_sender
from app.reminders.deliver import Deliverer
from app.reminders.registry import SOURCES, Tick
from app.telegram.client import TelegramClient, get_telegram_client
from app.todos.service import TodoService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/cron", tags=["cron"])

LOOKBACK = dt.timedelta(minutes=10)  # a late or skipped run still sends; the log stops repeats
LOCK_SECONDS = 240


class CronResult(Schema):
    users: int
    sent: int
    skipped: bool = False


def check_cron_secret(authorization: str | None = Header(default=None)) -> None:
    secret = get_settings().cron_secret
    if not secret:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "CRON_SECRET is not set")
    if not hmac.compare_digest(authorization or "", f"Bearer {secret}"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Bad cron secret")


@router.post(
    "/reminders",
    response_model=CronResult,
    operation_id="runReminders",
    dependencies=[Depends(check_cron_secret)],
)
async def run_reminders(
    session: AsyncSession = Depends(get_session),
    redis: Redis | None = Depends(get_redis),
    push: PushSender = Depends(get_push_sender),
    telegram: TelegramClient = Depends(get_telegram_client),
) -> CronResult:
    if redis is not None and not await redis.set(
        "lock:cron:reminders", "1", nx=True, ex=LOCK_SECONDS
    ):
        return CronResult(users=0, sent=0, skipped=True)
    now = dt.datetime.now(dt.UTC)
    deliverer = Deliverer(session, push, telegram)
    profiles = (await session.scalars(select(ProfileRow))).all()
    sent = 0
    for profile in profiles:
        try:
            today = now.astimezone(ZoneInfo(profile.timezone)).date()
            # Goal to-dos exist before anyone opens the app, so they can be reminded.
            await TodoService(session, profile.user_id, today).generate_goal_todos(today)
            tick = Tick(session, profile, now - LOOKBACK, now)
            for source in SOURCES:
                for due in await source(tick):
                    if tick.fires(due) and await deliverer.deliver(profile, due):
                        sent += 1
        except Exception:  # one user's bad data must not stop everyone's reminders
            logger.exception("Reminders failed for a user")
    return CronResult(users=len(profiles), sent=sent)
