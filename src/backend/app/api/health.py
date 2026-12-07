"""Ébresztő végpont: a frontend a főmenü betöltésekor hívja, hogy a Render
(és vele a Neon adatbázis) felébredjen, mire a játékosok végeznek egy meccsel."""
from __future__ import annotations

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.persistence.database import ping

router = APIRouter(tags=["health"])


@router.get("/health")
def health(request: Request) -> JSONResponse:
    db_ok = ping(request.app.state.engine)
    return JSONResponse(
        status_code=200 if db_ok else 503,
        content={"status": "ok" if db_ok else "degraded", "database": "ok" if db_ok else "unreachable"},
    )
