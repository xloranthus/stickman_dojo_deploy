"""Adatbázis táblák (SQLModel).

Megjegyzés: ebben a fájlban szándékosan nincs ``from __future__ import annotations``,
mert az SQLModel a típusannotációkból építi fel az oszlopokat.

Minden időpontot időzónás (UTC) ``datetime``-ként tárolunk; az újabb SQLModel
verziók időzóna nélküli értéket el sem fogadnak.
"""
from datetime import datetime, timezone
from typing import Optional

from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PlayerTable(SQLModel, table=True):
    __tablename__ = "players"

    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(max_length=20)
    name_key: str = Field(max_length=20, unique=True, index=True)
    pin_hash: str = Field(max_length=200)
    created_at: datetime = Field(default_factory=utcnow)


class MatchTable(SQLModel, table=True):
    """Egy meccs (sorozat). A ``match_key`` a frontend ``seriesId``-ja, ha küldi, különben a ``matchId``."""

    __tablename__ = "matches"

    id: Optional[int] = Field(default=None, primary_key=True)
    match_key: str = Field(max_length=64, unique=True, index=True)
    map_id: Optional[str] = Field(default=None, max_length=32)
    p1_name: str = Field(max_length=20)
    p2_name: str = Field(max_length=20)
    created_at: datetime = Field(default_factory=utcnow)


class RoundTable(SQLModel, table=True):
    """Egy kör. A ``round_key`` a frontend ``matchId``-ja, ettől idempotens a mentés."""

    __tablename__ = "rounds"

    id: Optional[int] = Field(default=None, primary_key=True)
    round_key: str = Field(max_length=64, unique=True, index=True)
    match_id: int = Field(foreign_key="matches.id", index=True)
    played_at: datetime
    duration_seconds: float
    winner_side: Optional[str] = Field(default=None, max_length=2)  # "p1" / "p2" / None = döntetlen

    p1_color: str = Field(max_length=32)
    p1_damage: int
    p1_hits: int
    p1_blocks: int
    p1_remaining_hp: float

    p2_color: str = Field(max_length=32)
    p2_damage: int
    p2_hits: int
    p2_blocks: int
    p2_remaining_hp: float
