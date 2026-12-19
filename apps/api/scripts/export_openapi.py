"""Write the OpenAPI schema to apps/api/openapi.json (the web app generates types from it).

Usage: uv run python -m scripts.export_openapi
"""

import json
from pathlib import Path

from app.main import app

OUT = Path(__file__).resolve().parent.parent / "openapi.json"

if __name__ == "__main__":
    OUT.write_text(json.dumps(app.openapi(), indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"Wrote {OUT}")
