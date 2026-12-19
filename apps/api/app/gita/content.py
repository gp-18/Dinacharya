"""The 700 verses and their daily order, shipped with the API as JSON (SPEC 3.1, 8).

Day N of using the app shows the Nth verse of the sequence, so no verse repeats
until all 700 have been shown, earlier days are always reproducible, and no
"shown" table is needed. Sources are in data/SOURCES.md.
"""

import json
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).parent / "data"


@dataclass(frozen=True)
class Verse:
    chapter: int
    verse: int
    sanskrit: str
    transliteration: str
    meaning_en: str
    meaning_hi: str | None
    apply_en: str | None
    source: str


@lru_cache
def sequence() -> tuple[Verse, ...]:
    """All verses in daily order: the curated practical ones first, then the rest."""
    verses = {
        (v["chapter"], v["verse"]): Verse(**v)
        for v in json.loads((DATA / "verses.json").read_text(encoding="utf-8"))
    }
    order = json.loads((DATA / "sequence.json").read_text(encoding="utf-8"))
    return tuple(verses[tuple(map(int, ref.split(".")))] for ref in order)  # type: ignore[index]


def verse_for(day: date, first_day: date) -> tuple[int, Verse]:
    """The verse for `day` and its 1-based position in the current round."""
    verses = sequence()
    index = (day - first_day).days % len(verses)
    return index + 1, verses[index]
