"""A meccsek domain modellje: ``Match`` (sorozat) és ``Round`` (egy kör).

Ezek sima Python osztályok, nem függenek sem a FastAPI-tól, sem az
adatbázistól. A ``persistence`` réteg alakítja át az adatbázis sorokat
ilyen objektumokká, a ``visitors`` csomag pedig ezeken dolgozik.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from typing import TYPE_CHECKING

from app.domain.visitable import Visitable

if TYPE_CHECKING:
    from app.visitors.base import MatchVisitor


DRAW = "draw"
"""A frontend ezt a szöveget küldi ``winner`` mezőként döntetlen esetén."""


class Side(str, Enum):
    """Melyik oldalon állt a játékos (P1 vagy P2)."""

    P1 = "p1"
    P2 = "p2"


@dataclass(frozen=True)
class PlayerRoundStats:
    """Egy játékos teljesítménye egyetlen körben."""

    name: str
    color: str
    damage_dealt: int
    hits_landed: int
    blocks_executed: int
    remaining_hp: float


@dataclass
class Round(Visitable):
    """Egy lejátszott kör. A frontend minden kör végén egy ilyet küld."""

    round_id: str
    played_at: datetime
    duration_seconds: float
    p1: PlayerRoundStats
    p2: PlayerRoundStats
    winner: Side | None  # None = döntetlen

    def stats_for(self, side: Side) -> PlayerRoundStats:
        return self.p1 if side is Side.P1 else self.p2

    @property
    def winner_name(self) -> str | None:
        if self.winner is None:
            return None
        return self.stats_for(self.winner).name

    # --- Visitor minta: ConcreteElement ---------------------------------
    def accept(self, visitor: "MatchVisitor") -> None:
        visitor.visit_round(self)


@dataclass
class Match(Visitable):
    """Egy meccs (sorozat), amely egy vagy több körből áll.

    A győztes a több megnyert kör alapján dől el; ha a két játékos ugyanannyi
    kört nyert, a meccs döntetlen.
    """

    match_id: str
    p1_name: str
    p2_name: str
    map_id: str | None = None
    rounds: list[Round] = field(default_factory=list)

    def name_of(self, side: Side) -> str:
        return self.p1_name if side is Side.P1 else self.p2_name

    def round_wins(self, side: Side) -> int:
        return sum(1 for r in self.rounds if r.winner is side)

    @property
    def winner(self) -> Side | None:
        p1, p2 = self.round_wins(Side.P1), self.round_wins(Side.P2)
        if p1 == p2:
            return None
        return Side.P1 if p1 > p2 else Side.P2

    @property
    def winner_name(self) -> str | None:
        return None if self.winner is None else self.name_of(self.winner)

    @property
    def is_draw(self) -> bool:
        return self.winner is None

    @property
    def started_at(self) -> datetime | None:
        return min((r.played_at for r in self.rounds), default=None)

    @property
    def duration_seconds(self) -> float:
        return sum(r.duration_seconds for r in self.rounds)

    def involves(self, player_name: str) -> bool:
        key = player_name.strip().casefold()
        return key in (self.p1_name.casefold(), self.p2_name.casefold())

    # --- Visitor minta: ConcreteElement ---------------------------------
    def accept(self, visitor: "MatchVisitor") -> None:
        """Először a meccset látogatja meg a visitor, majd sorban a köreit.

        Így a visitor a meccs szintű adatokat (győztes, pálya) és a kör
        szintű adatokat (sebzés, találatok) is megkapja, a bejárás logikája
        viszont itt, egy helyen marad.
        """
        visitor.visit_match(self)
        for round_ in self.rounds:
            round_.accept(visitor)
