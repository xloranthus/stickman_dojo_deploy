"""Stickman Dojo API – belépési pont.

Indítás: ``uvicorn app.main:app`` (a Dockerfile ezt használja).
"""
from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import health, maps, matches, players, rounds, stats
from app.config import DEV_SECRET_KEY, Settings
from app.persistence.database import create_db_engine, init_db
from app.services.errors import DomainError
from app.security import LoginThrottle

logger = logging.getLogger("stickman_dojo")

API_PREFIX = "/api/v1"


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_db_engine(settings.database_url)
        init_db(engine)
        app.state.engine = engine
        if settings.secret_key == DEV_SECRET_KEY:
            logger.warning("SECRET_KEY nincs beállítva – élesben (Renderen) mindenképp adj meg egyet!")
        yield
        engine.dispose()

    app = FastAPI(title="Stickman Dojo API", version="2.0.0", lifespan=lifespan)
    app.state.settings = settings
    app.state.login_throttle = LoginThrottle()

    # CORS: csak a megadott frontend címek (lokálisan Vite, élesben a GitHub Pages) hívhatják az API-t.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    @app.exception_handler(DomainError)
    async def domain_error_handler(_: Request, exc: DomainError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})

    app.include_router(health.router)
    for router in (matches.router, rounds.router, stats.router, players.router, maps.router):
        app.include_router(router, prefix=API_PREFIX)
    return app


app = create_app()
