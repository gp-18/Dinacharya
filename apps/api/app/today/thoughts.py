"""Thought of the day: original lines (data/thoughts.json), one per day in order (SPEC 3.1)."""

import json
from datetime import date
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).parent / "data" / "thoughts.json"


@lru_cache
def lines() -> tuple[tuple[str, str], ...]:
    return tuple((t["text"], t["note"]) for t in json.loads(DATA.read_text(encoding="utf-8")))


def thought_for(day: date, first_day: date) -> tuple[str, str]:
    """No line repeats until the whole list has been shown."""
    all_lines = lines()
    return all_lines[(day - first_day).days % len(all_lines)]
