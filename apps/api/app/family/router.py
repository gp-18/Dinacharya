from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

import app.family.hooks  # noqa: F401  (Needs attention, calendar)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.core.schemas import Schema
from app.family.schemas import (
    Chore,
    ChoreCreate,
    ChoreUpdate,
    FamilyBoard,
    FromMeals,
    ListCreate,
    ListItemCreate,
    ListItemUpdate,
    Person,
    PersonCreate,
    PersonUpdate,
    Plant,
    PlantCreate,
    PlantUpdate,
    SharedList,
)
from app.family.service import FamilyService
from app.profiles.deps import get_today

router = APIRouter(prefix="/api/family", tags=["family"])


def get_family(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
) -> FamilyService:
    return FamilyService(session, user.id, today)


Family = Annotated[FamilyService, Depends(get_family)]
NO_CONTENT = status.HTTP_204_NO_CONTENT
CREATED = status.HTTP_201_CREATED


class ChoreDone(Schema):
    done: bool


def no_content() -> Response:
    return Response(status_code=NO_CONTENT)


@router.get("", response_model=FamilyBoard, operation_id="familyBoard")
async def board(family: Family) -> FamilyBoard:
    """People, chores with whose turn it is, shared lists and plants."""
    return await family.board()


# ---------- people ----------


@router.post(
    "/people",
    response_model=Person,
    status_code=CREATED,
    operation_id="addPerson",
    dependencies=WRITE,
)
async def add_person(body: PersonCreate, family: Family) -> Person:
    return await family.add_person(body)


@router.patch(
    "/people/{person_id}", response_model=Person, operation_id="updatePerson", dependencies=WRITE
)
async def update_person(person_id: UUID, body: PersonUpdate, family: Family) -> Person:
    return await family.update_person(person_id, body)


@router.post(
    "/people/{person_id}/contacted",
    response_model=Person,
    operation_id="contactedPerson",
    dependencies=WRITE,
)
async def contacted(person_id: UUID, family: Family) -> Person:
    """Mark that you spoke today; the keep-in-touch rhythm restarts."""
    return await family.contacted(person_id)


@router.delete(
    "/people/{person_id}",
    status_code=NO_CONTENT,
    operation_id="deletePerson",
    dependencies=WRITE,
)
async def delete_person(person_id: UUID, family: Family) -> Response:
    await family.delete_person(person_id)
    return no_content()


# ---------- chores ----------


@router.post(
    "/chores",
    response_model=Chore,
    status_code=CREATED,
    operation_id="addChore",
    dependencies=WRITE,
)
async def add_chore(body: ChoreCreate, family: Family) -> Chore:
    return await family.add_chore(body)


@router.patch(
    "/chores/{chore_id}", response_model=Chore, operation_id="updateChore", dependencies=WRITE
)
async def update_chore(chore_id: UUID, body: ChoreUpdate, family: Family) -> Chore:
    return await family.update_chore(chore_id, body)


@router.put(
    "/chores/{chore_id}/done", response_model=Chore, operation_id="markChore", dependencies=WRITE
)
async def mark_chore(chore_id: UUID, body: ChoreDone, family: Family) -> Chore:
    """Done (or undone) for the current turn."""
    return await family.mark_chore(chore_id, body.done)


@router.delete(
    "/chores/{chore_id}", status_code=NO_CONTENT, operation_id="deleteChore", dependencies=WRITE
)
async def delete_chore(chore_id: UUID, family: Family) -> Response:
    await family.delete_chore(chore_id)
    return no_content()


# ---------- lists ----------


@router.post(
    "/lists",
    response_model=SharedList,
    status_code=CREATED,
    operation_id="addList",
    dependencies=WRITE,
)
async def add_list(body: ListCreate, family: Family) -> SharedList:
    return await family.add_list(body)


@router.patch(
    "/lists/{list_id}", response_model=SharedList, operation_id="renameList", dependencies=WRITE
)
async def rename_list(list_id: UUID, body: ListCreate, family: Family) -> SharedList:
    return await family.rename_list(list_id, body)


@router.delete(
    "/lists/{list_id}", status_code=NO_CONTENT, operation_id="deleteList", dependencies=WRITE
)
async def delete_list(list_id: UUID, family: Family) -> Response:
    await family.delete_list(list_id)
    return no_content()


@router.post(
    "/lists/{list_id}/items",
    response_model=SharedList,
    operation_id="addListItem",
    dependencies=WRITE,
)
async def add_item(list_id: UUID, body: ListItemCreate, family: Family) -> SharedList:
    return await family.add_item(list_id, body)


@router.post(
    "/lists/{list_id}/clear-done",
    response_model=SharedList,
    operation_id="clearDoneItems",
    dependencies=WRITE,
)
async def clear_done(list_id: UUID, family: Family) -> SharedList:
    return await family.clear_done(list_id)


@router.post(
    "/lists/{list_id}/from-meals",
    response_model=SharedList,
    operation_id="listFromMeals",
    dependencies=WRITE,
)
async def from_meals(list_id: UUID, body: FromMeals, family: Family) -> SharedList:
    """Add that week's meal-plan groceries that aren't already on the list."""
    return await family.from_meals(list_id, body.week_start)


@router.patch(
    "/items/{item_id}",
    response_model=SharedList,
    operation_id="updateListItem",
    dependencies=WRITE,
)
async def update_item(item_id: UUID, body: ListItemUpdate, family: Family) -> SharedList:
    return await family.update_item(item_id, body)


@router.delete(
    "/items/{item_id}",
    response_model=SharedList,
    operation_id="deleteListItem",
    dependencies=WRITE,
)
async def delete_item(item_id: UUID, family: Family) -> SharedList:
    return await family.delete_item(item_id)


# ---------- plants ----------


@router.post(
    "/plants",
    response_model=Plant,
    status_code=CREATED,
    operation_id="addPlant",
    dependencies=WRITE,
)
async def add_plant(body: PlantCreate, family: Family) -> Plant:
    return await family.add_plant(body)


@router.patch(
    "/plants/{plant_id}", response_model=Plant, operation_id="updatePlant", dependencies=WRITE
)
async def update_plant(plant_id: UUID, body: PlantUpdate, family: Family) -> Plant:
    return await family.update_plant(plant_id, body)


@router.post(
    "/plants/{plant_id}/water", response_model=Plant, operation_id="waterPlant", dependencies=WRITE
)
async def water(plant_id: UUID, family: Family) -> Plant:
    return await family.water(plant_id)


@router.delete(
    "/plants/{plant_id}", status_code=NO_CONTENT, operation_id="deletePlant", dependencies=WRITE
)
async def delete_plant(plant_id: UUID, family: Family) -> Response:
    await family.delete_plant(plant_id)
    return no_content()
