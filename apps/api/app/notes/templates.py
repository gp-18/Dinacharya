"""Page templates (SPEC 3.11). Written as Markdown and converted, so they stay readable."""

from app.notes.convert import Node, from_markdown

TEMPLATES: dict[str, tuple[str, str]] = {
    "meeting": (
        "Meeting notes",
        """# Meeting notes

**When:**

**Who:**

## Agenda
-

## Notes
-

## Decisions
-

## Action items
- [ ]
""",
    ),
    "study": (
        "Study notes",
        """# Study notes

**Topic:**

**Source:**

## Key ideas
-

## In my own words


## Questions to revise
- [ ]

## Practice
- [ ]
""",
    ),
    "trip": (
        "Trip plan",
        """# Trip plan

**Dates:**

**Budget:**

## Plan by day
### Day 1
-

## Bookings
- [ ] Travel
- [ ] Stay

## Packing
- [ ] Charger
- [ ] Medicines
- [ ] ID cards

## Places to see
-
""",
    ),
    "reading": (
        "Reading notes",
        """# Reading notes

**Book:**

**Author:**

**Started:**

## Summary


## Ideas worth keeping
-

## Quotes
>

## What I'll do differently
- [ ]
""",
    ),
}


def template(key: str) -> tuple[str, Node] | None:
    found = TEMPLATES.get(key)
    if found is None:
        return None
    name, md = found
    _, doc = from_markdown(md)
    return name, doc
