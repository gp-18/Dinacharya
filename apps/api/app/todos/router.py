from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status

from app.core.rate_limit import WRITE
from app.todos.schemas import PlannedCreate, Todo, TodoCreate, TodoDay, TodoUpdate
from app.todos.service import TodoService, get_todo_service

router = APIRouter(prefix="/api/todos", tags=["todos"])


@router.get("", response_model=TodoDay, operation_id="listTodos")
async def list_todos(
    day: date | None = Query(default=None, alias="date", description="Defaults to today"),
    todos: TodoService = Depends(get_todo_service),
) -> TodoDay:
    """A day's to-dos. Reading today makes today's to-dos from your goals first."""
    return await todos.day(day or todos.today)


@router.post(
    "",
    response_model=Todo,
    status_code=status.HTTP_201_CREATED,
    operation_id="createTodo",
    dependencies=WRITE,
)
async def create_todo(body: TodoCreate, todos: TodoService = Depends(get_todo_service)) -> Todo:
    return await todos.create(body)


@router.post("/planned", response_model=Todo, operation_id="makePlannedTodo", dependencies=WRITE)
async def make_planned(body: PlannedCreate, todos: TodoService = Depends(get_todo_service)) -> Todo:
    """Make a later day's goal to-do now, optionally at a time."""
    return await todos.make_planned(body)


@router.patch("/{todo_id}", response_model=Todo, operation_id="updateTodo", dependencies=WRITE)
async def update_todo(
    todo_id: UUID, body: TodoUpdate, todos: TodoService = Depends(get_todo_service)
) -> Todo:
    """Edit, move or tick a to-do. Ticking a goal to-do logs progress to its goal."""
    return await todos.update(todo_id, body)


@router.delete(
    "/{todo_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteTodo",
    dependencies=WRITE,
)
async def delete_todo(todo_id: UUID, todos: TodoService = Depends(get_todo_service)) -> Response:
    await todos.delete(todo_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
