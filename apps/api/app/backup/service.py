"""JSON export and import of everything (SPEC 3.15).

Export: every user-owned table, the user's rows only, in foreign-key order.
Import: a merge into the signed-in account. Rows that already exist are skipped,
nothing is deleted, and `user_id` is always the importer's. An id that belongs to
another user (say, a backup restored into a second account on the same database)
gets a fresh id, and every reference to it in the file follows. A file from when weeks
started on Monday is moved to Sunday weeks, as migrations 0024 and 0025 did.
"""

import datetime as dt
import json
from collections.abc import Iterable, Iterator
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from pydantic import ValidationError
from sqlalchemy import ARRAY, Column, Table, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

import app.models  # noqa: F401  (registers every table)
from app.core.errors import invalid
from app.core.models import Base
from app.core.weeks import week_start
from app.profiles.models import ProfileRow
from app.profiles.schemas import ProfileSettings

APP = "dinacharya"
VERSION = 1
MAX_BYTES = 20_000_000
CHUNK = 500

# Device-bound, secret or derived rows that don't belong in a backup.
EXCLUDED = frozenset(
    {
        "push_subscriptions",
        "notification_log",
        "reminder_snoozes",
        "focus_alarms",
        "telegram_link_codes",
        "google_links",
        "google_events",
    }
)
PROFILE = ProfileRow.__tablename__
# Profile fields tied to this account or device, never copied.
PROFILE_SKIP = frozenset({"telegram_chat_id"})


def user_tables() -> list[Table]:
    """User-owned tables in foreign-key order (parents first), the profile included."""
    return [
        t
        for t in Base.metadata.sorted_tables
        if "user_id" in t.c and "id" in t.c and t.name not in EXCLUDED
    ]


def _columns(table: Table) -> list[Column[Any]]:
    """Stored columns (generated ones, like the notes search vector, are left out)."""
    return [c for c in table.columns if c.computed is None]


# ---------- to and from JSON ----------


def to_json(value: Any) -> Any:
    if isinstance(value, UUID | Decimal):
        return str(value)
    if isinstance(value, dt.date | dt.time):  # datetime is a date
        return value.isoformat()
    if isinstance(value, list | tuple):
        return [to_json(v) for v in value]
    return value


def _python_type(column_type: Any) -> type | None:
    try:
        return column_type.python_type  # type: ignore[no-any-return]
    except NotImplementedError:
        return None


def _convert(kind: type | None, value: Any) -> Any:
    if value is None or kind is None:
        return value
    if kind is UUID:
        return UUID(str(value))
    if kind is dt.datetime:
        return dt.datetime.fromisoformat(value)
    if kind is dt.date:
        return dt.date.fromisoformat(value)
    if kind is dt.time:
        return dt.time.fromisoformat(value)
    if kind is Decimal:
        return Decimal(str(value))
    if kind is float:
        return float(value)
    return value


def from_json(column: Column[Any], value: Any) -> Any:
    """A JSON value back to what the column stores (ValueError/TypeError when it can't)."""
    if value is None:
        return None
    if isinstance(column.type, ARRAY):
        if not isinstance(value, list):
            raise TypeError(f"{column.name} should be a list")
        item = _python_type(column.type.item_type)
        return [_convert(item, v) for v in value]
    return _convert(_python_type(column.type), value)


def _is_uuid(column: Column[Any]) -> bool:
    kind = column.type.item_type if isinstance(column.type, ARRAY) else column.type
    return _python_type(kind) is UUID


# Where a week's first day is stored.
WEEK_COLUMNS = {
    "goals": "period_start",
    "goal_targets": "date",
    "weekly_plans": "week_start",
    "meal_plans": "week_start",
    "savings_challenges": "start_date",
}


def to_sunday_weeks(
    name: str, rows: list[dict[str, Any]], weekly_goals: set[UUID]
) -> list[dict[str, Any]]:
    """Rows from a backup made when weeks started on Monday, on today's Sunday weeks."""
    column = WEEK_COLUMNS.get(name)
    if column is None:
        return rows
    out = []
    for row in rows:
        day = row.get(column)
        if name == "goals" and row.get("period") != "week":
            day = None
        if name == "goal_targets":
            if row.get("level") != "week":
                day = None
            elif row.get("goal_id") not in weekly_goals:
                if day is not None and day != week_start(day):
                    continue  # a month's old week total: it's added up from the days instead
                day = None
        if day is not None and day.isoweekday() == 1:
            ahead = 6 if name == "meal_plans" and row.get("day") == 7 else -1
            row = {**row, column: day + dt.timedelta(days=ahead)}
        out.append(row)
    return out


def _chunks(items: list[Any], size: int = CHUNK) -> Iterator[list[Any]]:
    for i in range(0, len(items), size):
        yield items[i : i + size]


# ---------- export ----------


async def export_data(session: AsyncSession, user_id: UUID) -> dict[str, Any]:
    tables: dict[str, list[dict[str, Any]]] = {}
    for table in user_tables():
        cols = _columns(table)
        query = select(*cols).where(table.c.user_id == user_id)
        if "created_at" in table.c:  # parents before children within a table, mostly
            query = query.order_by(table.c.created_at, table.c.id)
        rows = await session.execute(query)
        out = [{k: to_json(v) for k, v in row._mapping.items()} for row in rows]
        if table.name == PROFILE:
            out = [{k: v for k, v in r.items() if k not in PROFILE_SKIP} for r in out]
        tables[table.name] = out
    return {
        "app": APP,
        "version": VERSION,
        "exported_at": dt.datetime.now(dt.UTC).isoformat(),
        "tables": tables,
    }


# ---------- import ----------


def parse(data: bytes) -> dict[str, list[dict[str, Any]]]:
    """The file's tables, or a 422 when it isn't a Dinacharya backup."""
    if len(data) > MAX_BYTES:
        raise invalid("That file is over 20 MB")
    try:
        doc = json.loads(data)
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise invalid("That isn't a JSON file") from None
    if (
        not isinstance(doc, dict)
        or doc.get("app") != APP
        or not isinstance(doc.get("tables"), dict)
    ):
        raise invalid("That isn't a Dinacharya backup")
    if not isinstance(doc.get("version"), int) or doc["version"] > VERSION:
        raise invalid("This backup comes from a newer version of Dinacharya")
    tables = doc["tables"]
    return {
        name: [r for r in rows if isinstance(r, dict)]
        for name, rows in tables.items()
        if isinstance(rows, list)
    }


class Importer:
    def __init__(self, session: AsyncSession, user_id: UUID) -> None:
        self.session = session
        self.user_id = user_id
        self.remap: dict[UUID, UUID] = {}
        self.added: dict[str, int] = {}
        self.skipped = 0
        self._owned_tables = {t.name for t in user_tables()} | EXCLUDED

    async def run(self, tables: dict[str, list[dict[str, Any]]]) -> None:
        plan = [(t, tables[t.name]) for t in user_tables() if tables.get(t.name)]
        prepared: list[tuple[Table, list[dict[str, Any]]]] = []
        weekly_goals: set[UUID] = set()
        for table, raw in plan:
            if table.name == PROFILE:
                await self._profile(raw[0])
                continue
            rows = self._convert(table, raw)
            if table.name == "goals":
                weekly_goals = {r["id"] for r in rows if r.get("period") == "week"}
            rows = to_sunday_weeks(table.name, rows, weekly_goals)
            await self._claim_ids(table, rows)
            prepared.append((table, rows))
        # References are rewritten only once every remapped id is known.
        for table, rows in prepared:
            rows = await self._own_references(table, [self._apply_remap(table, r) for r in rows])
            await self._insert(table, rows)

    def _convert(self, table: Table, raw: list[dict[str, Any]]) -> list[dict[str, Any]]:
        cols = {c.name: c for c in _columns(table)}
        out = []
        for r in raw:
            try:
                row = {k: from_json(cols[k], v) for k, v in r.items() if k in cols}
            except (ValueError, TypeError):
                self.skipped += 1
                continue
            if not isinstance(row.get("id"), UUID):
                self.skipped += 1
                continue
            row["user_id"] = self.user_id
            out.append(row)
        return out

    async def _claim_ids(self, table: Table, rows: list[dict[str, Any]]) -> None:
        """Ids already used by someone else get a fresh one."""
        for chunk in _chunks([r["id"] for r in rows]):
            taken = await self.session.scalars(
                select(table.c.id).where(table.c.id.in_(chunk), table.c.user_id != self.user_id)
            )
            for old in taken:
                self.remap[old] = uuid4()

    def _apply_remap(self, table: Table, row: dict[str, Any]) -> dict[str, Any]:
        if not self.remap:
            return row
        out = dict(row)
        for col in _columns(table):
            value = out.get(col.name)
            if col.name == "user_id" or value is None or not _is_uuid(col):
                continue
            if isinstance(value, list):
                out[col.name] = [self.remap.get(v, v) for v in value]
            else:
                out[col.name] = self.remap.get(value, value)
        return out

    async def _own_references(
        self, table: Table, rows: list[dict[str, Any]]
    ) -> list[dict[str, Any]]:
        """Drop rows whose foreign keys point at another user's rows."""
        for fk in table.foreign_keys:
            target = fk.column.table
            if target.name not in self._owned_tables or "user_id" not in target.c:
                continue  # global tables (e.g. the Gita) and auth.users
            name = fk.parent.name
            if name == "user_id":
                continue
            refs = {r[name] for r in rows if r.get(name) is not None}
            foreign: set[Any] = set()
            for chunk in _chunks(list(refs)):
                foreign.update(
                    await self.session.scalars(
                        select(fk.column).where(
                            fk.column.in_(chunk), target.c.user_id != self.user_id
                        )
                    )
                )
            if foreign:
                kept = [r for r in rows if r.get(name) not in foreign]
                self.skipped += len(rows) - len(kept)
                rows = kept
        return rows

    async def _insert(self, table: Table, rows: list[dict[str, Any]]) -> None:
        added = 0
        for chunk in _chunks(rows):
            try:
                async with self.session.begin_nested():
                    added += await self._write(table, chunk)
            except DBAPIError:
                # One bad row (a missing parent, a global id from another database)
                # shouldn't sink the rest: retry one by one.
                for row in chunk:
                    try:
                        async with self.session.begin_nested():
                            added += await self._write(table, [row])
                    except DBAPIError:
                        self.skipped += 1
        if added:
            self.added[table.name] = added

    async def _write(self, table: Table, rows: Iterable[dict[str, Any]]) -> int:
        # Rows can have different keys; group them so each insert has one shape.
        count = 0
        groups: dict[tuple[str, ...], list[dict[str, Any]]] = {}
        for r in rows:
            groups.setdefault(tuple(sorted(r)), []).append(r)
        for group in groups.values():
            stmt = insert(table).values(group).on_conflict_do_nothing().returning(table.c.id)
            count += len((await self.session.scalars(stmt)).all())
        return count

    async def _profile(self, raw: dict[str, Any]) -> None:
        fields = ProfileSettings.model_fields.keys() - PROFILE_SKIP
        try:
            settings = ProfileSettings.model_validate({k: v for k, v in raw.items() if k in fields})
        except ValidationError:
            self.skipped += 1
            return
        keys = set(raw) & fields
        values = settings.model_dump(include=keys)
        # JSONB settings (targets, Pomodoro) are stored in their JSON form.
        as_json = settings.model_dump(mode="json", include=keys)
        for key in keys:
            if isinstance(values[key], dict):
                values[key] = as_json[key]
        if values:
            await self.session.execute(
                update(ProfileRow).where(ProfileRow.user_id == self.user_id).values(**values)
            )
            self.added[PROFILE] = 1


async def import_data(session: AsyncSession, user_id: UUID, data: bytes) -> Importer:
    importer = Importer(session, user_id)
    await importer.run(parse(data))
    return importer
