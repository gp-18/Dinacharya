from typing import Literal

from fastapi import APIRouter

from app.core.schemas import Schema

router = APIRouter(prefix="/api/health", tags=["health"])


class Health(Schema):
    status: Literal["ok"] = "ok"


@router.get("", response_model=Health, operation_id="getHealth")
async def health() -> Health:
    """Liveness check; needs no auth, database or Redis."""
    return Health()
