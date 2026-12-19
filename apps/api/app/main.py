"""FastAPI entrypoint. Vercel serves the module-level `app`."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import health
from app.core.config import get_settings
from app.profiles import router as profiles

ROUTERS = [health.router, profiles.router]


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Dinacharya API",
        version="0.1.0",
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_methods=["*"],
            allow_headers=["Authorization", "Content-Type"],
        )
    for router in ROUTERS:
        app.include_router(router)
    return app


app = create_app()
