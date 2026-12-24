"""Trim GeoNames cities15000.txt to the columns "nearest city" needs.

    curl -LO https://download.geonames.org/export/dump/cities15000.zip && unzip cities15000.zip
    uv run python scripts/build_cities.py cities15000.txt

Writes app/profiles/data/cities.tsv.gz: name, country code, lat, lng, one city a line.
GeoNames data is CC BY 4.0 (https://www.geonames.org); see app/profiles/data/SOURCES.md.
"""

import csv
import gzip
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "app" / "profiles" / "data" / "cities.tsv.gz"


def main(src: str) -> None:
    rows = []
    with open(src, encoding="utf-8", newline="") as f:
        for col in csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
            name, lat, lng, country = col[1], float(col[4]), float(col[5]), col[8]
            rows.append(f"{name}\t{country}\t{lat:.4f}\t{lng:.4f}")
    rows.sort()
    with gzip.open(OUT, "wt", encoding="utf-8", compresslevel=9) as out:
        out.write("\n".join(rows) + "\n")
    print(f"{len(rows)} cities -> {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main(sys.argv[1])
