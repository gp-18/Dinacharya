import pytest
from httpx import AsyncClient

pytestmark = pytest.mark.anyio


async def test_health_needs_no_auth(client: AsyncClient) -> None:
    response = await client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
