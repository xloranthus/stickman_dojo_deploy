"""A meccs mentés sémái.

* ``MatchSubmission`` – a csapat által megállapodott forma: a frontend a meccs végén
  egyszer elküldi a két nevet és a körök listáját (``POST /api/v1/matches``).
* ``MatchPayload`` – átmeneti, körönkénti forma, amit a mostani ``MatchController`` küld
  (``POST /api/v1/rounds``). Törölhető, ha a frontend átállt a ``MatchSubmission``-re.
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum

from pydantic import Field

from app.schemas.common import CamelModel


# --------------------------------------------------------------------------- új forma


class RoundResult(str, Enum):
    P1_WON = "P1_WON"
    P2_WON = "P2_WON"
    DRAW = "DRAW"


class RoundPlayerStats(CamelModel):
    damage: int = Field(ge=0)
    hits: int = Field(ge=0)
    blocks: int = Field(ge=0)


class RoundSubmission(CamelModel):
    p1: RoundPlayerStats
    p2: RoundPlayerStats
    result: RoundResult
    duration_seconds: float | None = Field(default=None, ge=0, description="Opcionális: a kör hossza másodpercben")


class MatchSubmission(CamelModel):
    """Egy teljes meccs, amit a frontend a meccs végén egyszer küld el."""

    p1_name: str = Field(min_length=1, max_length=40)
    p2_name: str = Field(min_length=1, max_length=40)
    rounds: list[RoundSubmission] = Field(min_length=1, max_length=50)
    match_id: str | None = Field(
        default=None, min_length=1, max_length=64,
        description="Opcionális azonosító; ugyanazzal az azonosítóval másodszor küldött meccs nem duplikálódik",
    )
    map_id: str | None = Field(default=None, max_length=32, description="Opcionális pálya-azonosító")
    played_at: datetime | None = Field(default=None, description="Opcionális: a meccs kezdete (alapból a mentés ideje)")
    p1_token: str | None = Field(default=None, max_length=128, description="P1 PIN-ellenőrzéskor kapott tokenje")
    p2_token: str | None = Field(default=None, max_length=128, description="P2 PIN-ellenőrzéskor kapott tokenje")


class MatchCreated(CamelModel):
    match_id: str
    p1_name: str
    p2_name: str
    winner: str  # a győztes neve vagy 'draw'
    round_wins: "RoundScores"
    rounds_played: int
    created: bool  # False, ha ez a matchId már korábban el lett mentve


# ----------------------------------------------------------- átmeneti, körönkénti forma


class PlayerMatchData(CamelModel):
    name: str = Field(min_length=1, max_length=40)
    color: str = Field(max_length=32)
    damage_dealt: int = Field(ge=0)
    hits_landed: int = Field(ge=0)
    blocks_executed: int = Field(ge=0)
    remaining_hp: float = Field(ge=0)
    token: str | None = Field(default=None, max_length=128, description="PIN-ellenőrzéskor kapott token")


class PlayersDict(CamelModel):
    p1: PlayerMatchData
    p2: PlayerMatchData


class RoundScores(CamelModel):
    p1: int = Field(ge=0)
    p2: int = Field(ge=0)


class MatchPayload(CamelModel):
    match_id: str = Field(min_length=1, max_length=64, description="Egy kör azonosítója")
    timestamp: datetime
    duration_seconds: float = Field(ge=0)
    winner: str = Field(min_length=1, max_length=40, description="A győztes neve vagy 'draw'")
    players: PlayersDict
    current_series_score: RoundScores
    series_id: str | None = Field(default=None, min_length=1, max_length=64, description="Opcionális sorozat-azonosító")
    map_id: str | None = Field(default=None, max_length=32, description="Opcionális pálya-azonosító")


class MatchRecord(CamelModel):
    """A körönként mentett kör visszaigazolása (átmeneti végpont)."""

    id: int
    match_id: str
    series_id: str
    timestamp: datetime
    winner: str
    duration_seconds: float
    created: bool


class RoundOut(CamelModel):
    round_id: str
    played_at: datetime
    duration_seconds: float
    winner: str


class MatchSummaryOut(CamelModel):
    series_id: str
    map_id: str | None
    p1_name: str
    p2_name: str
    winner: str
    round_wins: RoundScores
    rounds: list[RoundOut]
    started_at: datetime | None
    duration_seconds: float


MatchCreated.model_rebuild()
