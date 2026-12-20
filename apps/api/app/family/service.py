"""Family (SPEC 3.13): people and keep-in-touch, chores, shared lists, plants."""

from collections import defaultdict
from datetime import date
from uuid import UUID

from sqlalchemy import delete, func, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import Owned
from app.core.errors import invalid
from app.family import rules
from app.family.models import ChoreRow, ListItemRow, ListRow, PlantRow
from app.family.schemas import (
    Chore,
    ChoreCreate,
    ChoreUpdate,
    FamilyBoard,
    ListCreate,
    ListItem,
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
from app.money.models import SplitShareRow
from app.people.models import PersonRow
from app.profiles.schemas import Targets
from app.wellbeing.service import HealthService

MAX_PEOPLE = 200
MAX_LISTS = 30
MAX_ITEMS_PER_LIST = 300


def person_out(row: PersonRow, today: date) -> Person:
    return Person(
        id=row.id,
        name=row.name,
        relation=row.relation,
        household=row.household,
        color=row.color,
        keep_every_days=row.keep_every_days,
        last_contact_on=row.last_contact_on,
        contact_due_on=rules.due(row.last_contact_on, row.keep_every_days, today)
        if row.keep_every_days
        else None,
    )


def chore_out(row: ChoreRow, today: date) -> Chore:
    t = rules.turn(row.member_ids, row.every, row.start_date, today)
    return Chore(
        id=row.id,
        title=row.title,
        member_ids=row.member_ids,
        every=row.every,
        turn_id=t.person,
        next_id=t.next,
        done=row.done_for == t.starts,
    )


def plant_out(row: PlantRow, today: date) -> Plant:
    due_on = rules.due(row.last_watered_on, row.every_days, today)
    return Plant(
        id=row.id,
        name=row.name,
        every_days=row.every_days,
        last_watered_on=row.last_watered_on,
        person_id=row.person_id,
        due_on=due_on,
        days_until=rules.days_until(due_on, today),
    )


class FamilyService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today
        self.people = Owned(session, user_id, PersonRow, "Person")
        self.chores = Owned(session, user_id, ChoreRow, "Chore")
        self.lists = Owned(session, user_id, ListRow, "List")
        self.list_items = Owned(session, user_id, ListItemRow, "List item")
        self.plants = Owned(session, user_id, PlantRow, "Plant")

    async def _count(self, model: type[PersonRow] | type[ListRow]) -> int:
        return (
            await self.session.scalar(select(func.count()).where(model.user_id == self.user_id))
            or 0
        )

    async def board(self) -> FamilyBoard:
        people = await self.people.all(
            order_by=(PersonRow.household.desc(), PersonRow.sort_order, PersonRow.name)
        )
        chores = await self.chores.all(order_by=(ChoreRow.sort_order,))
        lists = await self.lists.all(order_by=(ListRow.sort_order,))
        items = await self.list_items.all(order_by=(ListItemRow.done, ListItemRow.sort_order))
        by_list: dict[UUID, list[ListItem]] = defaultdict(list)
        for i in items:
            by_list[i.list_id].append(ListItem(id=i.id, text=i.text, done=i.done))
        plants = await self.plants.all(order_by=(PlantRow.name,))
        return FamilyBoard(
            people=[person_out(p, self.today) for p in people],
            chores=[chore_out(c, self.today) for c in chores],
            lists=[SharedList(id=x.id, name=x.name, items=by_list[x.id]) for x in lists],
            plants=sorted(
                (plant_out(p, self.today) for p in plants), key=lambda p: (p.due_on, p.name)
            ),
        )

    # ---------- people ----------

    async def _name_free(self, name: str, keep: UUID | None = None) -> None:
        """Names are unique per user, case-insensitively (splits find people by name)."""
        clash = await self.session.scalar(
            select(PersonRow.id).where(
                PersonRow.user_id == self.user_id,
                func.lower(PersonRow.name) == name.strip().lower(),
                PersonRow.id != keep if keep else true(),
            )
        )
        if clash:
            raise invalid(f"{name.strip()} is already in your people; edit them instead")

    async def add_person(self, data: PersonCreate) -> Person:
        if await self._count(PersonRow) >= MAX_PEOPLE:
            raise invalid(f"Family holds up to {MAX_PEOPLE} people")
        await self._name_free(data.name)
        row = await self.people.add(**data.model_dump())
        return person_out(row, self.today)

    async def update_person(self, person_id: UUID, data: PersonUpdate) -> Person:
        changes = data.model_dump(exclude_unset=True)
        if (d := changes.get("last_contact_on")) and d > self.today:
            raise invalid("Last contact can't be in the future")
        if changes.get("name"):
            await self._name_free(changes["name"], keep=person_id)
        row = await self.people.patch(
            person_id, changes, not_null={"name", "relation", "household", "color"}
        )
        return person_out(row, self.today)

    async def contacted(self, person_id: UUID) -> Person:
        row = await self.people.get(person_id)
        row.last_contact_on = self.today
        await self.session.flush()
        return person_out(row, self.today)

    async def delete_person(self, person_id: UUID) -> None:
        await self.people.get(person_id)
        shares = await self.session.scalar(
            select(func.count()).where(SplitShareRow.person_id == person_id)
        )
        if shares:
            raise invalid("This person is in a bill split in Money; settle or delete that first")
        for chore in await self.chores.all(ChoreRow.member_ids.contains([person_id])):
            chore.member_ids = [m for m in chore.member_ids if m != person_id]
            if not chore.member_ids:
                await self.session.delete(chore)
        await self.people.delete(person_id)

    # ---------- chores ----------

    async def _check_members(self, ids: list[UUID]) -> list[UUID]:
        unique = list(dict.fromkeys(ids))
        found = await self.session.scalar(
            select(func.count()).where(PersonRow.user_id == self.user_id, PersonRow.id.in_(unique))
        )
        if found != len(unique):
            raise invalid("Pick people from your family")
        return unique

    async def add_chore(self, data: ChoreCreate) -> Chore:
        members = await self._check_members(data.member_ids)
        row = await self.chores.add(
            title=data.title, member_ids=members, every=data.every, start_date=self.today
        )
        return chore_out(row, self.today)

    async def update_chore(self, chore_id: UUID, data: ChoreUpdate) -> Chore:
        changes = data.model_dump(exclude_unset=True)
        if changes.get("member_ids") is not None:
            changes["member_ids"] = await self._check_members(changes["member_ids"])
        if "every" in changes or "member_ids" in changes:
            changes["start_date"] = self.today  # the current person keeps today's turn
            changes["done_for"] = None
        row = await self.chores.patch(chore_id, changes, not_null={"title", "member_ids", "every"})
        return chore_out(row, self.today)

    async def mark_chore(self, chore_id: UUID, done: bool) -> Chore:
        row = await self.chores.get(chore_id)
        t = rules.turn(row.member_ids, row.every, row.start_date, self.today)
        row.done_for = t.starts if done else None
        await self.session.flush()
        return chore_out(row, self.today)

    async def delete_chore(self, chore_id: UUID) -> None:
        await self.chores.delete(chore_id)

    # ---------- lists ----------

    async def _list_out(self, list_id: UUID) -> SharedList:
        row = await self.lists.get(list_id)
        items = await self.list_items.all(
            ListItemRow.list_id == list_id, order_by=(ListItemRow.done, ListItemRow.sort_order)
        )
        return SharedList(
            id=row.id,
            name=row.name,
            items=[ListItem(id=i.id, text=i.text, done=i.done) for i in items],
        )

    async def add_list(self, data: ListCreate) -> SharedList:
        if await self._count(ListRow) >= MAX_LISTS:
            raise invalid(f"Family holds up to {MAX_LISTS} lists")
        row = await self.lists.add(name=data.name, sort_order=await self._count(ListRow))
        return SharedList(id=row.id, name=row.name, items=[])

    async def rename_list(self, list_id: UUID, data: ListCreate) -> SharedList:
        await self.lists.patch(list_id, {"name": data.name}, not_null={"name"})
        return await self._list_out(list_id)

    async def delete_list(self, list_id: UUID) -> None:
        await self.lists.delete(list_id)

    async def _add_items(self, list_id: UUID, texts: list[str]) -> int:
        have = await self.list_items.all(ListItemRow.list_id == list_id)
        open_ = {i.text.strip().lower() for i in have if not i.done}
        room = MAX_ITEMS_PER_LIST - len(have)
        added = 0
        for text in texts:
            clean = text.strip()[:120]
            if not clean or clean.lower() in open_:
                continue
            if added >= room:
                raise invalid(f"A list holds up to {MAX_ITEMS_PER_LIST} items")
            open_.add(clean.lower())
            self.session.add(
                ListItemRow(
                    user_id=self.user_id, list_id=list_id, text=clean, sort_order=len(have) + added
                )
            )
            added += 1
        await self.session.flush()
        return added

    async def add_item(self, list_id: UUID, data: ListItemCreate) -> SharedList:
        await self.lists.get(list_id)
        await self._add_items(list_id, [data.text])
        return await self._list_out(list_id)

    async def update_item(self, item_id: UUID, data: ListItemUpdate) -> SharedList:
        row = await self.list_items.patch(
            item_id, data.model_dump(exclude_unset=True), not_null={"text", "done"}
        )
        return await self._list_out(row.list_id)

    async def delete_item(self, item_id: UUID) -> SharedList:
        row = await self.list_items.get(item_id)
        list_id = row.list_id
        await self.list_items.delete(item_id)
        return await self._list_out(list_id)

    async def clear_done(self, list_id: UUID) -> SharedList:
        await self.lists.get(list_id)
        await self.session.execute(
            delete(ListItemRow).where(
                ListItemRow.user_id == self.user_id,
                ListItemRow.list_id == list_id,
                ListItemRow.done.is_(True),
            )
        )
        return await self._list_out(list_id)

    async def from_meals(self, list_id: UUID, week_start: date) -> SharedList:
        """Add the week's meal-plan groceries that aren't already on the list."""
        await self.lists.get(list_id)
        week = await HealthService(self.session, self.user_id, self.today, Targets()).meals(
            week_start
        )
        await self._add_items(list_id, [g.name for g in week.groceries])
        return await self._list_out(list_id)

    # ---------- plants ----------

    async def _check_person(self, person_id: UUID | None) -> None:
        if person_id:
            await self.people.get(person_id)

    async def add_plant(self, data: PlantCreate) -> Plant:
        await self._check_person(data.person_id)
        row = await self.plants.add(**data.model_dump())
        return plant_out(row, self.today)

    async def update_plant(self, plant_id: UUID, data: PlantUpdate) -> Plant:
        changes = data.model_dump(exclude_unset=True)
        await self._check_person(changes.get("person_id"))
        row = await self.plants.patch(plant_id, changes, not_null={"name", "every_days"})
        return plant_out(row, self.today)

    async def water(self, plant_id: UUID) -> Plant:
        row = await self.plants.get(plant_id)
        row.last_watered_on = self.today
        await self.session.flush()
        return plant_out(row, self.today)

    async def delete_plant(self, plant_id: UUID) -> None:
        await self.plants.delete(plant_id)
