"""Water, steps, sleep, the day's workout, self-care and the meal plan (SPEC 3.9)."""

from collections import Counter
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import Owned
from app.core.errors import invalid
from app.habits.service import auto_tick
from app.profiles.schemas import Targets
from app.wellbeing.models import DailyLogRow, MealRow, SelfCareItemRow, SelfCareLogRow, WorkoutRow
from app.wellbeing.schemas import (
    Exercise,
    Grocery,
    HealthDay,
    HealthLogWrite,
    HealthTargets,
    MealSlot,
    MealWeek,
    MealWrite,
    SelfCareItem,
    SelfCareUpdate,
    SleepNight,
    Workout,
    WorkoutWrite,
)

MAX_ITEMS = 50
DEFAULT_SELF_CARE = ["Skincare", "Stretch 5 min", "10 min outside", "No screens after 11"]


def _hours(value: object) -> float | None:
    return float(value) if value is not None else None  # type: ignore[arg-type]


def monday_of(day: date) -> date:
    return day - timedelta(days=day.weekday())


class HealthService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date, targets: Targets) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today
        self.targets = targets
        self.items = Owned(session, user_id, SelfCareItemRow, "Self-care item")

    def _check_day(self, day: date) -> None:
        if day > self.today:
            raise invalid("That day hasn't come yet")

    async def _log(self, day: date) -> DailyLogRow | None:
        row: DailyLogRow | None = await self.session.scalar(
            select(DailyLogRow).where(
                DailyLogRow.user_id == self.user_id, DailyLogRow.log_date == day
            )
        )
        return row

    async def _workout(self, day: date) -> WorkoutRow | None:
        row: WorkoutRow | None = await self.session.scalar(
            select(WorkoutRow).where(
                WorkoutRow.user_id == self.user_id, WorkoutRow.workout_date == day
            )
        )
        return row

    async def ensure_self_care(self) -> None:
        """A starter checklist on first use; the user owns it from there."""
        if await self.session.scalar(
            select(func.count()).where(SelfCareItemRow.user_id == self.user_id)
        ):
            return
        for n, name in enumerate(DEFAULT_SELF_CARE):
            self.session.add(SelfCareItemRow(user_id=self.user_id, name=name, sort_order=n))
        await self.session.flush()

    async def day(self, day: date) -> HealthDay:
        await self.ensure_self_care()
        log = await self._log(day)
        workout = await self._workout(day)
        last = await self.session.scalar(
            select(WorkoutRow)
            .where(WorkoutRow.user_id == self.user_id, WorkoutRow.workout_date < day)
            .order_by(WorkoutRow.workout_date.desc())
            .limit(1)
        )
        items = await self.items.all(
            SelfCareItemRow.archived.is_(False), order_by=[SelfCareItemRow.sort_order]
        )
        done = set(
            await self.session.scalars(
                select(SelfCareLogRow.item_id).where(
                    SelfCareLogRow.user_id == self.user_id, SelfCareLogRow.log_date == day
                )
            )
        )
        nights = dict(
            (
                await self.session.execute(
                    select(DailyLogRow.log_date, DailyLogRow.sleep_hours).where(
                        DailyLogRow.user_id == self.user_id,
                        DailyLogRow.log_date > day - timedelta(days=7),
                        DailyLogRow.log_date <= day,
                    )
                )
            ).all()
        )
        return HealthDay(
            date=day,
            water=log.water if log else 0,
            steps=log.steps if log else 0,
            sleep_hours=float(log.sleep_hours) if log and log.sleep_hours is not None else None,
            energy=log.energy if log else None,
            targets=HealthTargets(
                water=self.targets.water,
                steps=self.targets.steps,
                sleep_hours=self.targets.sleep_hours,
                bedtime=self.targets.bedtime,
            ),
            workout=Workout(
                title=workout.title,
                exercises=[Exercise.model_validate(e) for e in workout.exercises],
                done=workout.done_at is not None,
            )
            if workout
            else None,
            last_exercises=[
                Exercise(name=e["name"], detail=e.get("detail", ""))
                for e in (last.exercises if last else [])
            ],
            self_care=[SelfCareItem(id=i.id, name=i.name, done=i.id in done) for i in items],
            sleep_week=[
                SleepNight(date=d, hours=_hours(nights.get(d)))
                for d in (day - timedelta(days=6 - i) for i in range(7))
            ],
        )

    async def write_log(self, day: date, data: HealthLogWrite) -> HealthDay:
        self._check_day(day)
        changes = data.model_dump(exclude_unset=True)
        values = {
            k: v for k, v in changes.items() if v is not None or k in {"sleep_hours", "energy"}
        }
        if values:
            stmt = insert(DailyLogRow).values(user_id=self.user_id, log_date=day, **values)
            await self.session.execute(
                stmt.on_conflict_do_update(
                    constraint="daily_log_once", set_={**values, "updated_at": func.now()}
                )
            )
        return await self.day(day)

    async def write_workout(self, day: date, data: WorkoutWrite) -> HealthDay:
        """A workout with every exercise ticked counts as done and ticks workout habits."""
        self._check_day(day)
        row = await self._workout(day)
        if not data.exercises:
            if row:
                await self.session.delete(row)
            await self.session.flush()
            await auto_tick(self.session, self.user_id, "workout", day, done=False)
            return await self.day(day)
        if row is None:
            row = WorkoutRow(user_id=self.user_id, workout_date=day)
            self.session.add(row)
        row.title = data.title
        row.exercises = [e.model_dump() for e in data.exercises]
        finished = all(e.done for e in data.exercises)
        if finished and row.done_at is None:
            row.done_at = datetime.now(UTC)
        elif not finished:
            row.done_at = None
        await self.session.flush()
        await auto_tick(self.session, self.user_id, "workout", day, done=finished)
        return await self.day(day)

    # ---------- self-care ----------

    async def add_item(self, name: str) -> HealthDay:
        count = await self.session.scalar(
            select(func.count()).where(SelfCareItemRow.user_id == self.user_id)
        )
        if (count or 0) >= MAX_ITEMS:
            raise invalid(f"Up to {MAX_ITEMS} self-care items")
        await self.items.add(name=name.strip(), sort_order=count or 0)
        return await self.day(self.today)

    async def update_item(self, item_id: UUID, data: SelfCareUpdate) -> HealthDay:
        await self.items.patch(item_id, data.model_dump(exclude_unset=True), {"name", "archived"})
        return await self.day(self.today)

    async def delete_item(self, item_id: UUID) -> None:
        await self.items.delete(item_id)

    async def tick_item(self, item_id: UUID, day: date, done: bool) -> HealthDay:
        self._check_day(day)
        item = await self.items.get(item_id)
        if done:
            await self.session.execute(
                insert(SelfCareLogRow)
                .values(user_id=self.user_id, item_id=item.id, log_date=day)
                .on_conflict_do_nothing(constraint="self_care_once")
            )
        else:
            await self.session.execute(
                delete(SelfCareLogRow).where(
                    SelfCareLogRow.user_id == self.user_id,
                    SelfCareLogRow.item_id == item.id,
                    SelfCareLogRow.log_date == day,
                )
            )
        return await self.day(day)

    # ---------- meals ----------

    async def meals(self, week: date) -> MealWeek:
        monday = monday_of(week)
        rows = (
            await self.session.scalars(
                select(MealRow)
                .where(MealRow.user_id == self.user_id, MealRow.week_start == monday)
                .order_by(MealRow.day, MealRow.meal)
            )
        ).all()
        need: Counter[str] = Counter()
        names: dict[str, str] = {}
        for r in rows:
            seen: set[str] = set()
            for raw in r.ingredients:
                key = raw.strip().lower()
                if key and key not in seen:
                    seen.add(key)
                    need[key] += 1
                    names.setdefault(key, raw.strip())
        return MealWeek(
            week_start=monday,
            meals=[
                MealSlot(day=r.day, meal=r.meal, dish=r.dish, ingredients=r.ingredients)
                for r in rows
            ],
            groceries=[
                Grocery(name=names[k], meals=n)
                for k, n in sorted(need.items(), key=lambda kv: (-kv[1], kv[0]))
            ],
        )

    async def write_meal(self, data: MealWrite) -> MealWeek:
        monday = monday_of(data.week_start)
        where = (
            MealRow.user_id == self.user_id,
            MealRow.week_start == monday,
            MealRow.day == data.day,
            MealRow.meal == data.meal,
        )
        if not data.dish.strip():
            await self.session.execute(delete(MealRow).where(*where))
            return await self.meals(monday)
        ingredients = [i.strip()[:60] for i in data.ingredients if i.strip()]
        stmt = insert(MealRow).values(
            user_id=self.user_id,
            week_start=monday,
            day=data.day,
            meal=data.meal,
            dish=data.dish.strip(),
            ingredients=ingredients,
        )
        await self.session.execute(
            stmt.on_conflict_do_update(
                constraint="meal_slot",
                set_={
                    "dish": stmt.excluded.dish,
                    "ingredients": stmt.excluded.ingredients,
                    "updated_at": func.now(),
                },
            )
        )
        return await self.meals(monday)
