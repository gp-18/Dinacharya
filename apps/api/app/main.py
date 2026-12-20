"""FastAPI entrypoint. Vercel serves the module-level `app`."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import health
from app.blocks import router as blocks
from app.calendar import router as calendar
from app.core.config import get_settings
from app.cron import router as cron
from app.events import router as events
from app.family import router as family
from app.gita import router as gita
from app.goals import router as goals
from app.habits import router as habits
from app.inbox import router as inbox
from app.journal import router as journal
from app.library import router as library
from app.money import router as money
from app.notes import router as notes
from app.planning import router as planning
from app.pomodoro import router as pomodoro
from app.prep import router as prep
from app.profiles import router as profiles
from app.progress import router as progress
from app.push import router as push
from app.quick_add import router as quick_add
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
    push.router,
    telegram.router,
    money.router,
    notes.router,
    habits.router,
    journal.router,
    wellbeing.router,
    prep.router,
    family.router,
    library.router,
    planning.router,
    cron.router,
]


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
