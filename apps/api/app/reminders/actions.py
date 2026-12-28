"""What a reminder's buttons do (push and Telegram): tick the item, move it to tomorrow."""

from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.habits.models import HabitLogRow, HabitRow
from app.habits.service import rule_of, set_count
from app.todos.models import TodoRow
from app.todos.schemas import TodoUpdate
from app.todos.service import TodoService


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
