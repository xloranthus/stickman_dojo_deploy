"""Beállítások környezeti változókból.

Lokálisan a ``docker-compose.yml``, élesben a Render dashboardon
megadott változókból jönnek az értékek (lásd ``.env.example``).
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field

DEFAULT_DATABASE_URL = "sqlite:///./stickman_dojo.db"
DEFAULT_CORS_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"
DEV_SECRET_KEY = "dev-secret-change-me"


def normalize_database_url(url: str) -> str:
    """A Neon/Render ``postgres://`` vagy ``postgresql://`` címeit a psycopg 3 driverre állítja.

    A Neon dashboardon kimásolt connection string így módosítás nélkül
    beilleszthető a ``DATABASE_URL`` változóba.
    """
    url = url.strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_origins(value: str) -> list[str]:
    return [o.strip().rstrip("/") for o in value.split(",") if o.strip()]


@dataclass(frozen=True)
class Settings:
    database_url: str = DEFAULT_DATABASE_URL
    cors_origins: list[str] = field(default_factory=lambda: _parse_origins(DEFAULT_CORS_ORIGINS))
    secret_key: str = DEV_SECRET_KEY
    # Ha True, a /matches csak PIN-nel igazolt nevekkel fogad el meccset.
    # Addig érdemes False-on hagyni, amíg a frontend PIN képernyője el nem készül.
    require_player_tokens: bool = False

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            database_url=normalize_database_url(os.getenv("DATABASE_URL", DEFAULT_DATABASE_URL)),
            cors_origins=_parse_origins(os.getenv("CORS_ORIGINS", DEFAULT_CORS_ORIGINS)),
            secret_key=os.getenv("SECRET_KEY", DEV_SECRET_KEY),
            require_player_tokens=_parse_bool(os.getenv("REQUIRE_PLAYER_TOKENS")),
        )
