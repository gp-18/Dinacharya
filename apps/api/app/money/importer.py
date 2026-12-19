"""Bank statement and old-app import (SPEC 3.10): CSV or XLSX, column mapping,
duplicate detection by hash and rules that pick categories."""

import csv
import hashlib
import io
import re
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from uuid import UUID

from openpyxl import load_workbook
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import invalid
from app.money.ledger import Ledger
from app.money.models import TransactionRow
from app.money.schemas import DateFormat, ImportMapping, ImportPreview, ImportResult

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 10_000
SAMPLE = 10

HEADER_GUESS: dict[str, tuple[str, ...]] = {
    "date": ("txn date", "transaction date", "value date", "date"),
    "description": (
        "description",
        "narration",
        "particulars",
        "details",
        "remarks",
        "merchant",
        "note",
        "title",
    ),
    "debit": ("debit", "withdrawal", "withdrawal amt", "dr", "money out", "paid out"),
    "credit": ("credit", "deposit", "deposit amt", "cr", "money in", "paid in"),
    "amount": ("amount", "amt", "value"),
    "category": ("category",),
    "kind": ("type", "kind", "transaction type"),
}
MONTHS = {
    m: i
    for i, m in enumerate(
        ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1
    )
}


# ---------- reading files ----------


def read_table(filename: str, data: bytes) -> list[list[str]]:
    if len(data) > MAX_BYTES:
        raise invalid("The file is larger than 5 MB")
    if not data:
        raise invalid("The file is empty")
    if filename.lower().endswith((".xlsx", ".xlsm")):
        rows = _read_xlsx(data)
    elif filename.lower().endswith((".csv", ".txt")):
        rows = _read_csv(data)
    else:
        raise invalid("Upload a .csv or .xlsx file")
    rows = [r for r in rows if any(c.strip() for c in r)]
    if len(rows) > MAX_ROWS:
        raise invalid(f"The file has more than {MAX_ROWS} rows; split it into smaller files")
    return rows


def _read_csv(data: bytes) -> list[list[str]]:
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            text = data.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:  # pragma: no cover - cp1252 decodes almost anything
        raise invalid("Couldn't read the file's text")
    try:
        dialect: type[csv.Dialect] | csv.Dialect = csv.Sniffer().sniff(
            text[:4096], delimiters=",;\t|"
        )
    except csv.Error:
        dialect = csv.excel
    return [[c.strip() for c in row] for row in csv.reader(io.StringIO(text), dialect)]


def _read_xlsx(data: bytes) -> list[list[str]]:
    try:
        book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception as exc:  # openpyxl raises many kinds for a bad file
        raise invalid("Couldn't open that spreadsheet") from exc
    sheet = book.worksheets[0]
    out = []
    for row in sheet.iter_rows(values_only=True):
        out.append([_cell(c) for c in row])
        if len(out) > MAX_ROWS + 50:
            break
    book.close()
    return out


def _cell(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value).strip()


def header_index(rows: list[list[str]]) -> int:
    """Statements often start with a few lines about the account; the header is the
    first row that names a date column."""
    for i, row in enumerate(rows[:25]):
        if any("date" in c.lower() for c in row):
            return i
    return 0


def guess_mapping(headers: list[str]) -> ImportMapping:
    found: dict[str, int] = {}
    lower = [h.strip().lower() for h in headers]
    for field, names in HEADER_GUESS.items():
        for name in names:
            hit = next(
                (
                    i
                    for i, h in enumerate(lower)
                    if h == name or h.startswith(name + " ") or h.startswith(name + "(")
                ),
                None,
            )
            if hit is None:
                hit = next(
                    (i for i, h in enumerate(lower) if name in h and i not in found.values()), None
                )
            if hit is not None and hit not in found.values():
                found[field] = hit
                break
    if "debit" in found and "credit" in found:
        found.pop("amount", None)
    return ImportMapping(**found)


def preview(filename: str, data: bytes) -> ImportPreview:
    rows = read_table(filename, data)
    if not rows:
        raise invalid("The file has no rows")
    h = header_index(rows)
    headers = rows[h]
    body = rows[h + 1 :]
    width = len(headers)
    return ImportPreview(
        headers=headers,
        rows=[(r + [""] * width)[:width] for r in body[:SAMPLE]],
        total_rows=len(body),
        guess=guess_mapping(headers),
    )


# ---------- parsing values ----------


def parse_amount(text: str) -> Decimal | None:
    """'1,450.00', '₹ 340', '(250.00)', '-90', '1,200 Cr', '75 Dr' -> signed Decimal."""
    t = text.strip()
    if not t:
        return None
    sign = 1
    low = t.lower()
    if low.endswith("dr"):
        sign, t = -1, t[:-2]
    elif low.endswith("cr"):
        t = t[:-2]
    if t.startswith("(") and t.endswith(")"):
        sign, t = -1, t[1:-1]
    t = re.sub(r"[^\d.\-]", "", t)
    if t.startswith("-"):
        sign, t = -sign, t[1:]
    try:
        value = Decimal(t)
    except InvalidOperation:
        return None
    return sign * value if value else None


def parse_date(text: str, fmt: DateFormat = "auto") -> date | None:
    t = text.strip()
    if not t:
        return None
    iso = re.match(r"^(\d{4})-(\d{1,2})-(\d{1,2})", t)
    if iso:
        return _safe_date(int(iso.group(1)), int(iso.group(2)), int(iso.group(3)))
    named = re.match(r"^(\d{1,2})[\s\-/.]*([A-Za-z]{3})[A-Za-z]*[\s\-/.,]*(\d{2,4})", t)
    if named and named.group(2).lower() in MONTHS:
        return _safe_date(
            _year(named.group(3)), MONTHS[named.group(2).lower()], int(named.group(1))
        )
    parts = re.match(r"^(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{1,4})", t)
    if not parts:
        return None
    a, b, c = (int(x) for x in parts.groups())
    if fmt == "ymd" or a > 31:
        return _safe_date(_year(str(a)), b, c)
    if fmt == "mdy":
        return _safe_date(_year(str(c)), a, b)
    # dmy is the default (Indian statements); fall back to mdy only when it can't be dmy.
    return _safe_date(_year(str(c)), b, a) or (
        _safe_date(_year(str(c)), a, b) if fmt == "auto" else None
    )


def _year(text: str) -> int:
    y = int(text)
    return y + 2000 if y < 100 else y


def _safe_date(y: int, m: int, d: int) -> date | None:
    try:
        return date(y, m, d)
    except ValueError:
        return None


def row_hash(account_id: UUID, day: date, amount: Decimal, description: str, nth: int) -> str:
    """Same account, date, amount and description = the same entry. `nth` keeps two
    identical rows in one file (two coffees the same day) as two entries."""
    clean = " ".join(description.upper().split())
    key = f"{account_id}|{day.isoformat()}|{amount:.2f}|{clean}|{nth}"
    return hashlib.sha256(key.encode()).hexdigest()


@dataclass(slots=True)
class Parsed:
    day: date
    amount: Decimal  # signed: negative is money out
    description: str
    category: str
    kind: str | None


def parse_rows(rows: list[list[str]], m: ImportMapping) -> tuple[list[Parsed], int]:
    """Readable rows and how many were skipped."""
    if m.date is None or (m.amount is None and m.debit is None and m.credit is None):
        raise invalid("Choose the date column and an amount column (or debit and credit)")

    def col(row: list[str], i: int | None) -> str:
        return row[i] if i is not None and i < len(row) else ""

    out, skipped = [], 0
    for row in rows:
        day = parse_date(col(row, m.date), m.date_format)
        if m.amount is not None:
            amount = parse_amount(col(row, m.amount))
        else:
            debit, credit = parse_amount(col(row, m.debit)), parse_amount(col(row, m.credit))
            amount = -abs(debit) if debit else abs(credit) if credit else None
        if day is None or amount is None:
            skipped += 1
            continue
        kind_text = col(row, m.kind).lower()
        kind = (
            "income"
            if kind_text.startswith(("inc", "credit", "cr"))
            else "expense"
            if kind_text
            else None
        )
        out.append(Parsed(day, amount, col(row, m.description)[:300], col(row, m.category), kind))
    # One signed column with no minus anywhere: an expense app's export, so all spending.
    if m.amount is not None and m.kind is None and all(p.amount > 0 for p in out):
        for p in out:
            p.amount = -p.amount
    return out, skipped


async def commit(
    session: AsyncSession,
    user_id: UUID,
    account_id: UUID,
    filename: str,
    data: bytes,
    m: ImportMapping,
) -> ImportResult:
    ledger = Ledger(session, user_id)
    await ledger.ensure_defaults()
    await ledger.check_account(account_id)
    rows = read_table(filename, data)
    parsed, skipped = parse_rows(rows[header_index(rows) + 1 :], m)
    seen: Counter[str] = Counter()
    added = duplicates = categorised = 0
    for p in parsed:
        kind = p.kind or ("expense" if p.amount < 0 else "income")
        base = f"{p.day}|{p.amount}|{p.description.upper()}"
        seen[base] += 1
        category_id = None
        if p.category:
            row = await ledger.category_by_name(p.category, kind, create=True)
            category_id = row.id if row else None
        elif p.description:
            category_id = await ledger.classify(p.description, kind)
        inserted = await session.scalar(
            insert(TransactionRow)
            .values(
                user_id=user_id,
                kind=kind,
                account_id=account_id,
                amount=abs(p.amount),
                category_id=category_id,
                merchant=p.description[:120],
                note="Imported",
                date=p.day,
                import_hash=row_hash(account_id, p.day, p.amount, p.description, seen[base]),
            )
            .on_conflict_do_nothing(index_elements=["user_id", "import_hash"])
            .returning(TransactionRow.id)
        )
        if inserted is None:
            duplicates += 1
        else:
            added += 1
            categorised += category_id is not None
    return ImportResult(
        added=added, duplicates=duplicates, skipped=skipped, categorised=categorised
    )
