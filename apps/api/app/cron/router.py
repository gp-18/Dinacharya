"""Scheduled jobs, called by Supabase pg_cron (supabase/cron.sql): reminders every 5 minutes,
the IPO feed twice a day."""

import datetime as dt
import hmac
import logging
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import Field
from redis.asyncio import Redis
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

import app.reminders.sources  # noqa: F401  (registers the built-in sources)
from app.backup.store import BackupStore, get_backup_store
from app.backup.weekly import weekly_store
from app.core.config import get_settings
from app.core.db import get_session
from app.core.redis import get_redis
from app.core.schemas import Schema
from app.cron.health import REMINDERS, is_late, last_run, record_run
from app.cron.jobs import JOBS
from app.google.deps import sync_after_run
from app.ipos.router import get_downloader
from app.ipos.schemas import IpoUpdateResult
from app.ipos.service import FeedService
from app.ipos.update import Get
from app.pomodoro.models import FocusAlarmRow
from app.profiles.models import ProfileRow
from app.push.sender import PushSender, get_push_sender
from app.reminders.deliver import Deliverer
from app.reminders.models import ReminderSnoozeRow
from app.reminders.policy import hold_until, notify_of, wanted
from app.reminders.registry import SOURCES, Due, Tick
from app.telegram.backup import weekly_backup
from app.telegram.client import TelegramClient, get_telegram_client
from app.today.weather import WeatherSource, get_weather_source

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
    dependencies=[Depends(check_cron_secret), Depends(sync_after_run)],
)
async def run_reminders(
    session: AsyncSession = Depends(get_session),
    redis: Redis | None = Depends(get_redis),
    push: PushSender = Depends(get_push_sender),
    telegram: TelegramClient = Depends(get_telegram_client),
    weather: WeatherSource = Depends(get_weather_source),
    store: BackupStore = Depends(get_backup_store),
) -> CronResult:
    if redis is not None and not await redis.set(
        "lock:cron:reminders", "1", nx=True, ex=LOCK_SECONDS
    ):
        return CronResult(users=0, sent=0, skipped=True)
    now = dt.datetime.now(dt.UTC)
    deliverer = Deliverer(session, push, telegram)
    user_ids = (await session.scalars(select(ProfileRow.user_id))).all()
    sent = 0
    for user_id in user_ids:
        try:
            # A savepoint per user: one user's bad data rolls back only their part.
            async with session.begin_nested():
                profile = await session.scalar(
                    select(ProfileRow).where(ProfileRow.user_id == user_id)
                )
                if profile is None:
                    continue
                today = now.astimezone(ZoneInfo(profile.timezone)).date()
                for job in JOBS:
                    await job(session, profile, today)
                tick = Tick(session, profile, now - LOOKBACK, now, weather, redis)
                notify = notify_of(profile)
                focus_ends = await session.scalar(
                    select(FocusAlarmRow.fire_at).where(
                        FocusAlarmRow.user_id == user_id,
                        FocusAlarmRow.kind == "focus",
                        FocusAlarmRow.fire_at > now,
                    )
                )
                for source in SOURCES:
                    for due in await source(tick):
                        if not tick.fires(due) or not wanted(notify, due):
                            continue
                        later = hold_until(notify, profile, due, now, focus_ends)
                        if await deliverer.deliver(profile, due, later):
                            sent += 1
                # Snoozed and held reminders that have fired: keep the table small.
                await session.execute(
                    delete(ReminderSnoozeRow).where(
                        ReminderSnoozeRow.user_id == user_id,
                        ReminderSnoozeRow.fire_at < now - dt.timedelta(days=1),
                    )
                )
        except Exception:  # one user's bad data must not stop everyone's reminders
            logger.exception("Reminders failed for a user")
            continue
        try:  # on its own savepoint: a failed backup must not undo the reminders just sent
            async with session.begin_nested():
                if await weekly_backup(session, profile, now - LOOKBACK, now, telegram):
                    sent += 1
                await weekly_store(session, profile, now, store)
        except Exception:
            logger.exception("Weekly backup failed for a user")
    await record_run(session, REMINDERS, now)
    return CronResult(users=len(user_ids), sent=sent)


class WatchResult(Schema):
    late: bool = Field(description="The 5-minute job hasn't run for 20 minutes or more")
    warned: int
    stored: int = Field(description="Weekly backups saved now after failing earlier")


@router.get(
    "/watch",
    response_model=WatchResult,
    operation_id="watchCron",
    dependencies=[Depends(check_cron_secret)],
)
async def watch(
    session: AsyncSession = Depends(get_session),
    push: PushSender = Depends(get_push_sender),
    telegram: TelegramClient = Depends(get_telegram_client),
    store: BackupStore = Depends(get_backup_store),
) -> WatchResult:
    """Once a day from Vercel's own cron (vercel.json), so it runs even when Supabase's
    pg_cron doesn't: warn when reminders have stopped, and catch up on a failed backup."""
    now = dt.datetime.now(dt.UTC)
    ran_at = await last_run(session, REMINDERS)
    late = is_late(ran_at, now)
    deliverer = Deliverer(session, push, telegram)
    warned = stored = 0
    for profile in (await session.scalars(select(ProfileRow))).all():
        if late:
            when = (
                f"They last ran {ran_at.astimezone(ZoneInfo(profile.timezone)):%d %b at %H:%M}."
                if ran_at
                else "They have never run."
            )
            note = Due(
                source="watch",
                source_id=profile.user_id,
                occurrence=now,
                offset=0,
                title="Reminders have stopped",
                body=f"{when} Check the cron job in Supabase.",
                url="/settings",
                snoozable=False,
            )
            warned += await deliverer.deliver(profile, note)
        try:
            async with session.begin_nested():
                stored += await weekly_store(session, profile, now, store, retry_failed=True)
        except Exception:
            logger.exception("Weekly backup failed for a user")
    return WatchResult(late=late, warned=warned, stored=stored)


IPO_LOCK_SECONDS = 600


@router.post(
    "/ipos",
    response_model=IpoUpdateResult,
    operation_id="runIpoUpdate",
    dependencies=[Depends(check_cron_secret)],
)
async def run_ipo_update(
    session: AsyncSession = Depends(get_session),
    redis: Redis | None = Depends(get_redis),
    get: Get = Depends(get_downloader),
) -> IpoUpdateResult:
    """Twice a day (supabase/cron.sql): fetch the GMP sites and save the IPO feed."""
    if redis is not None and not await redis.set(
        "lock:cron:ipos", "1", nx=True, ex=IPO_LOCK_SECONDS
    ):
        return IpoUpdateResult(ok=True, ipos=0, failed=["skipped: an update is already running"])
    result = await FeedService(session).update(get)
    if not result.ok:
        logger.error("IPO update: no site gave a GMP; the old figures were kept")
    return result


class AlarmResult(Schema):
    sent: int
    dropped: int


ALARM_STALE = dt.timedelta(minutes=30)


@router.post(
    "/alarms",
    response_model=AlarmResult,
    operation_id="runFocusAlarms",
    dependencies=[Depends(check_cron_secret)],
)
async def run_focus_alarms(
    session: AsyncSession = Depends(get_session),
    push: PushSender = Depends(get_push_sender),
    telegram: TelegramClient = Depends(get_telegram_client),
) -> AlarmResult:
    """Every 15 seconds while one is due (supabase/cron.sql): "Focus done" and "Break over"
    pushes. Alarms more than 30 minutes late are dropped, not sent."""
    now = dt.datetime.now(dt.UTC)
    due = (
        await session.scalars(
            select(FocusAlarmRow)
            .where(FocusAlarmRow.fire_at <= now + dt.timedelta(seconds=5))
            .with_for_update(skip_locked=True)
        )
    ).all()
    deliverer = Deliverer(session, push, telegram)
    sent = dropped = 0
    for alarm in due:
        profile = await session.scalar(
            select(ProfileRow).where(ProfileRow.user_id == alarm.user_id)
        )
        if profile is not None and now - alarm.fire_at <= ALARM_STALE:
            note = Due(
                source="focus",
                source_id=alarm.id,
                occurrence=alarm.fire_at,
                offset=0,
                title=alarm.title,
                body=alarm.body,
                url="/focus",
                snoozable=False,
                tag="focus-timer",
            )
            sent += await deliverer.deliver(profile, note)
        else:
            dropped += 1
        await session.delete(alarm)
    return AlarmResult(sent=sent, dropped=dropped)
