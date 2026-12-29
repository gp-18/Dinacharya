"""Units people type for a number goal, and when two of them mean the same thing."""

HOURS = frozenset({"h", "hr", "hrs", "hour", "hours"})
MINUTES = frozenset({"m", "min", "mins", "minute", "minutes"})
RUPEES = frozenset({"₹", "rs", "inr", "rupee", "rupees"})


def clean(unit: str | None) -> str:
    return (unit or "").strip().lower()


def same_unit(a: str | None, b: str | None) -> bool:
    """`h` and `Hours` are the same; hours and minutes aren't (nothing is converted)."""
    a, b = clean(a), clean(b)
    return a == b or any(a in names and b in names for names in (HOURS, MINUTES, RUPEES))
