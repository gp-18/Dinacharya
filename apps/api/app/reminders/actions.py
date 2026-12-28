"""What a reminder's buttons do (push and Telegram): tick the item, move it to tomorrow."""

import hashlib
from datetime import UTC, date, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.habits.models import HabitLogRow, HabitRow
from app.habits.service import rule_of, set_count
from app.reminders.models import ReminderSnoozeRow
from app.todos.models import TodoRow
from app.todos.schemas import TodoUpdate
from app.todos.service import TodoService
from app.wellbeing.models import DailyLogRow


async def tick_todo(session: AsyncSession, user_id: UUID, todo_id: UUID, today: date) -> bool:
    row = await session.scalar(
        select(TodoRow).where(
            TodoRow.id == todo_id, TodoRow.user_id == user_id, TodoRow.dismissed_at.is_(None)
        )
    )
    if row is None or row.done_at is not None:
        return False
    # Through the service, so a goal to-do logs its progress like a tap in the app.
    await TodoService(session, user_id, today).update(todo_id, TodoUpdate(done=True))
    return True


async def tick_habit(session: AsyncSession, user_id: UUID, habit_id: UUID, day: date) -> bool:
    row = await session.scalar(
        select(HabitRow).where(
            HabitRow.id == habit_id, HabitRow.user_id == user_id, HabitRow.archived.is_(False)
        )
    )
    if row is None or not rule_of(row).scheduled(day):
        return False
    count = await session.scalar(
        select(HabitLogRow.count).where(
            HabitLogRow.user_id == user_id,
            HabitLogRow.habit_id == habit_id,
            HabitLogRow.log_date == day,
        )
    )
    if (count or 0) >= row.target_count:
        return False
    await set_count(session, user_id, habit_id, day, row.target_count)
    return True


async def todo_to_tomorrow(
    session: AsyncSession, user_id: UUID, todo_id: UUID, today: date
) -> bool:
    """Move an open own to-do to tomorrow (counts as a move, like Close the day)."""
    row = await session.scalar(
        select(TodoRow).where(
            TodoRow.id == todo_id, TodoRow.user_id == user_id, TodoRow.dismissed_at.is_(None)
        )
    )
    if row is None or row.done_at is not None or row.source != "own":
        return False
    await TodoService(session, user_id, today).update(
        todo_id, TodoUpdate(date=today + timedelta(days=1))
    )
    return True


async def add_glass(session: AsyncSession, user_id: UUID, occurrence: datetime, day: date) -> bool:
    """One more glass of water on `day`. Adding isn't repeatable like ticking, so each
    reminder counts once: a spent row in the snoozes table (it never fires) remembers it."""
    mark = f"glass:{user_id}:{int(occurrence.timestamp())}"
    fresh = await session.scalar(
        insert(ReminderSnoozeRow)
        .values(
            user_id=user_id,
            token_hash=hashlib.sha256(mark.encode()).hexdigest(),
            source="water",
            source_id=user_id,
            title="Water",
            body="",
            url="/health",
            fire_at=datetime.now(UTC) - timedelta(hours=1),
        )
        .on_conflict_do_nothing(index_elements=[ReminderSnoozeRow.token_hash])
        .returning(ReminderSnoozeRow.id)
    )
    if fresh is None:
        return False
    stmt = insert(DailyLogRow).values(user_id=user_id, log_date=day, water=1)
    await session.execute(
        stmt.on_conflict_do_update(
            constraint="daily_log_once",
            set_={"water": func.least(DailyLogRow.water + 1, 40), "updated_at": func.now()},
        )
    )
    return True


async def do_done(
    session: AsyncSession,
    user_id: UUID,
    source: str,
    source_id: UUID,
    occurrence: datetime,
    tz: ZoneInfo,
) -> bool:
    """The reminder's main button (`snooze.DONE_LABELS`); False when there was nothing to do."""
    day = occurrence.astimezone(tz).date()
    if source == "todo":
        return await tick_todo(session, user_id, source_id, datetime.now(tz).date())
    if source == "water":
        return await add_glass(session, user_id, occurrence, day)
    return await tick_habit(session, user_id, source_id, day)
