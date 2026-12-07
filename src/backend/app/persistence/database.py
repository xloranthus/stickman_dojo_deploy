"""Adatbázis-kapcsolat (SQLModel / SQLAlchemy engine).

* Lokálisan és a tesztekben SQLite, a docker compose-ban és élesben Postgres.
* Neon esetén a kapcsolatok alvás után megszakadhatnak, ezért ``pool_pre_ping``.
"""
from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel, create_engine

from app.persistence import tables  # noqa: F401  (regisztrálja a táblákat a metadata-ban)


def create_db_engine(database_url: str) -> Engine:
    if database_url.startswith("sqlite"):
        kwargs: dict = {"connect_args": {"check_same_thread": False}}
        if ":memory:" in database_url:
            kwargs["poolclass"] = StaticPool  # egyetlen közös in-memory adatbázis (tesztek)
        return create_engine(database_url, **kwargs)
    return create_engine(database_url, pool_pre_ping=True, pool_recycle=300, pool_size=5, max_overflow=5)


def init_db(engine: Engine) -> None:
    """Létrehozza a hiányzó táblákat (meglévő adatot nem módosít)."""
    SQLModel.metadata.create_all(engine)


def ping(engine: Engine) -> bool:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:  # noqa: BLE001 – a /health végpont csak állapotot jelez
        return False
