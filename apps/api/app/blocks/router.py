from datetime import date, time
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.blocks.models import TimeBlockRow
from app.blocks.schemas import TimeBlock, TimeBlockCreate, TimeBlockUpdate
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid, not_found
from app.core.rate_limit import WRITE
from app.profiles.deps import get_today
from app.todos.models import TodoRow

router = APIRouter(prefix="/api/time-blocks", tags=["time-blocks"])

NOT_NULL = {"date", "start_time", "end_time", "title", "kind"}


class BlockService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today

    async def day(self, day: date) -> list[TimeBlock]:
        rows = await self.session.scalars(
            select(TimeBlockRow)
            .where(TimeBlockRow.user_id == self.user_id, TimeBlockRow.date == day)
            .order_by(TimeBlockRow.start_time, TimeBlockRow.id)
        )
        return [TimeBlock.model_validate(r) for r in rows]

    async def _check_todo(self, todo_id: UUID | None) -> None:
        if todo_id and not await self.session.scalar(
            select(TodoRow.id).where(TodoRow.id == todo_id, TodoRow.user_id == self.user_id)
        ):
            raise not_found("To-do")

    async def _block(self, block_id: UUID) -> TimeBlockRow:
        row = await self.session.scalar(
            select(TimeBlockRow).where(
                TimeBlockRow.id == block_id, TimeBlockRow.user_id == self.user_id
            )
        )
        if row is None:
            raise not_found("Time block")
        return row

    async def create(self, data: TimeBlockCreate) -> TimeBlock:
        await self._check_todo(data.todo_id)
        row = TimeBlockRow(
            user_id=self.user_id, **data.model_dump(exclude={"date"}), date=data.date or self.today
        )
        self.session.add(row)
        await self.session.flush()
        return TimeBlock.model_validate(row)

    async def update(self, block_id: UUID, data: TimeBlockUpdate) -> TimeBlock:
        row = await self._block(block_id)
        changes = data.model_dump(exclude_unset=True)
        if nulls := sorted(k for k, v in changes.items() if v is None and k in NOT_NULL):
            raise invalid(f"These fields can't be empty: {', '.join(nulls)}")
        await self._check_todo(changes.get("todo_id"))
        for key, value in changes.items():
            setattr(row, key, value)
        if row.end_time <= row.start_time:
            raise invalid("A block must end after it starts")
        if changes.keys() & {"start_time", "todo_id"}:
            await self._retime_todo(row, row.start_time)
        await self.session.flush()
        return TimeBlock.model_validate(row)

    async def delete(self, block_id: UUID) -> None:
        row = await self._block(block_id)
        await self._retime_todo(row, None)
        await self.session.delete(row)

    async def _retime_todo(self, block: TimeBlockRow, at: time | None) -> None:
        """A to-do that has a time keeps it the same as its block (see TodoService)."""
        if block.todo_id:
            await self.session.execute(
                update(TodoRow)
                .where(
                    TodoRow.id == block.todo_id,
                    TodoRow.date == block.date,
                    TodoRow.time.is_not(None),
                )
                .values(time=at)
            )


def get_block_service(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
) -> BlockService:
    return BlockService(session, user.id, today)


@router.get("", response_model=list[TimeBlock], operation_id="listTimeBlocks")
async def list_blocks(
    day: date | None = Query(default=None, alias="date", description="Defaults to today"),
    blocks: BlockService = Depends(get_block_service),
) -> list[TimeBlock]:
    return await blocks.day(day or blocks.today)


@router.post(
    "",
    response_model=TimeBlock,
    status_code=status.HTTP_201_CREATED,
    operation_id="createTimeBlock",
    dependencies=WRITE,
)
async def create_block(
    body: TimeBlockCreate, blocks: BlockService = Depends(get_block_service)
) -> TimeBlock:
    return await blocks.create(body)


@router.patch(
    "/{block_id}", response_model=TimeBlock, operation_id="updateTimeBlock", dependencies=WRITE
)
async def update_block(
    block_id: UUID, body: TimeBlockUpdate, blocks: BlockService = Depends(get_block_service)
) -> TimeBlock:
    return await blocks.update(block_id, body)


@router.delete(
    "/{block_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteTimeBlock",
    dependencies=WRITE,
)
async def delete_block(
    block_id: UUID, blocks: BlockService = Depends(get_block_service)
) -> Response:
    await blocks.delete(block_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
