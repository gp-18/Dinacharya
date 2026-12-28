"""FastAPI entrypoint. Vercel serves the module-level `app`."""

from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app import health
from app.backup import router as backup
from app.blocks import router as blocks
from app.calendar import router as calendar
from app.core.config import get_settings
from app.cron import router as cron
from app.events import router as events
from app.family import router as family
from app.gita import router as gita
from app.goals import router as goals
from app.google import router as google
from app.habits import router as habits
from app.inbox import router as inbox
from app.ipos import router as ipos
from app.journal import router as journal
from app.library import router as library
from app.manifest import router as manifest
from app.money import router as money
from app.notes import router as notes
from app.planning import router as planning
from app.pomodoro import router as pomodoro
from app.prep import router as prep
from app.profiles import router as profiles
from app.progress import router as progress
from app.push import router as push
from app.quick_add import router as quick_add
from app.reminders import router as reminders
from app.review import router as review
from app.routines import router as routines
from app.savings import router as savings
from app.search import router as search
from app.telegram import router as telegram
from app.today import router as today
from app.todos import router as todos
from app.trips import router as trips
from app.wellbeing import router as wellbeing

ROUTERS = [
    health.router,
    profiles.router,
    goals.router,
    routines.router,
    todos.router,
    inbox.router,
    quick_add.router,
    search.router,
    today.router,
    gita.router,
    blocks.router,
    trips.router,
    calendar.router,
    pomodoro.router,
    progress.router,
    events.router,
    google.router,
    push.router,
    reminders.router,
    telegram.router,
    money.router,
    savings.router,
    ipos.router,
    notes.router,
    habits.router,
    journal.router,
    manifest.router,
    review.router,
    wellbeing.router,
    prep.router,
    family.router,
    library.router,
    planning.router,
    backup.router,
    cron.router,
]


def create_app() -> FastAPI:
    settings = get_settings()
    # Interactive docs only outside production (the schema is committed as openapi.json).
    public_docs = settings.environment != "production"
    app = FastAPI(
        title="Dinacharya API",
        version="0.1.0",
        docs_url="/api/docs" if public_docs else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if public_docs else None,
    )

    @app.middleware("http")
    async def security_headers(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        """Personal data: never stored by shared caches, never sniffed as another type."""
        response = await call_next(request)
        response.headers.setdefault("Cache-Control", "private, no-store")
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        return response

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
