"""The shipped Gita data stays complete and consistent (SPEC 3.1, 8)."""

import json
from collections import Counter

from app.gita.content import DATA, sequence

CHAPTER_VERSES = [47, 72, 43, 42, 29, 47, 30, 28, 34, 42, 55, 20, 34, 27, 20, 24, 28, 78]


def test_all_700_verses_once_each() -> None:
    verses = json.loads((DATA / "verses.json").read_text(encoding="utf-8"))
    counts = Counter(v["chapter"] for v in verses)
    assert [counts[c] for c in range(1, 19)] == CHAPTER_VERSES
    assert len({(v["chapter"], v["verse"]) for v in verses}) == 700
    assert all(v["sanskrit"] and v["transliteration"] and v["meaning_en"] for v in verses)


def test_daily_order_shows_every_verse_once_practical_ones_first() -> None:
    order = sequence()
    assert len(order) == len({(v.chapter, v.verse) for v in order}) == 700
    assert (order[0].chapter, order[0].verse) == (2, 47)
    assert all(v.meaning_hi and v.apply_en for v in order[:108])
