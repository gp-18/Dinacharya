"""Nearest city for a lat/lng, from a bundled GeoNames list. Offline: no lookup service."""

import gzip
import heapq
import math
from dataclasses import dataclass
from functools import cache
from pathlib import Path

CITIES = Path(__file__).parent / "data" / "cities.tsv.gz"


@dataclass(frozen=True)
class Place:
    name: str
    country: str
    lat: float
    lng: float


@cache
def _places() -> tuple[Place, ...]:
    with gzip.open(CITIES, "rt", encoding="utf-8") as f:
        rows = (line.rstrip("\n").split("\t") for line in f if line.strip())
        return tuple(Place(n, c, float(la), float(lo)) for n, c, la, lo in rows)


def km_between(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance (haversine)."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = (
        math.sin((p2 - p1) / 2) ** 2
        + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    )
    return 2 * 6371.0 * math.asin(min(1.0, math.sqrt(a)))


def nearest(lat: float, lng: float) -> Place:
    # Cheap flat-earth score to pick a shortlist, then the exact distance for the winner.
    k = math.cos(math.radians(lat))

    def score(p: Place) -> float:
        dlng = (p.lng - lng + 540) % 360 - 180
        return (p.lat - lat) ** 2 + (dlng * k) ** 2

    shortlist = heapq.nsmallest(5, _places(), key=score)
    return min(shortlist, key=lambda p: km_between(lat, lng, p.lat, p.lng))
