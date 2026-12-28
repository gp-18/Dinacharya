"""Is the 5-minute job still running? Each run leaves its time; the app and a daily
Vercel cron (independent of Supabase's pg_cron) look at how old it is."""

from datetime import datetime, timedelta

from sqlalchemy import DateTime, String, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base

REMINDERS = "reminders"
LATE_AFTER = timedelta(minutes=20)  # four missed runs


class CronRunRow(Base):
    __tablename__ = "cron_runs"

    name: Mapped[str] = mapped_column(String(20), primary_key=True)
    ran_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


async def record_run(session: AsyncSession, name: str, now: datetime) -> None:
    await session.execute(
        insert(CronRunRow)
        .values(name=name, ran_at=now)
        .on_conflict_do_update(index_elements=[CronRunRow.name], set_={"ran_at": now})
    )


async def last_run(session: AsyncSession, name: str) -> datetime | None:
    ran_at: datetime | None = await session.scalar(
        select(CronRunRow.ran_at).where(CronRunRow.name == name)
    )
    return ran_at


def is_late(ran_at: datetime | None, now: datetime) -> bool:
    return ran_at is None or now - ran_at > LATE_AFTER
