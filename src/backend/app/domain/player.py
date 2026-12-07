"""Játékos és ranglista-bejegyzés domain osztályok."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime


def name_key(name: str) -> str:
    """A nevek kis- és nagybetűtől függetlenül egyediek ("Kristóf" == "kristóf")."""
    return name.strip().casefold()


@dataclass(frozen=True)
class Player:
    """Egy lefoglalt játékosnév. A PIN-t csak hash-elve tároljuk."""

    name: str
    pin_hash: str
    created_at: datetime

    @property
    def key(self) -> str:
        return name_key(self.name)


@dataclass
class PlayerStat:
    """Egy játékos összesített eredménye a ranglistához.

    A ``LeaderboardVisitor`` tölti fel a meccsek bejárása közben.
    """

    name: str
    matches_played: int = 0
    wins: int = 0
    draws: int = 0
    losses: int = 0
    rounds_played: int = 0
    rounds_won: int = 0
    damage_dealt: int = 0
    hits_landed: int = 0
    blocks_executed: int = 0

    @property
    def win_rate(self) -> float:
        """Győzelmi arány 0 és 1 között (a meccsek alapján)."""
        return self.wins / self.matches_played if self.matches_played else 0.0
