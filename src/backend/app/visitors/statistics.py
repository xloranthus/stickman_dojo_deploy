"""Visitor minta – *ConcreteVisitor*: összesített statisztika.

Ugyanazt a meccs–kör szerkezetet járja be, mint a ``LeaderboardVisitor``,
de teljesen más eredményt állít elő. Ez mutatja a minta lényegét:
új művelet = új visitor osztály, a domain osztályok változatlanok.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

from app.domain.match import Match, Round
from app.domain.player import name_key
from app.visitors.base import MatchVisitor


@dataclass
class MatchStatistics:
    total_matches: int = 0
    total_rounds: int = 0
    drawn_matches: int = 0
    total_duration_seconds: float = 0.0
    total_damage: int = 0
    total_hits: int = 0
    total_blocks: int = 0
    unique_players: int = 0
    matches_per_map: dict[str, int] = field(default_factory=dict)

    @property
    def average_match_duration_seconds(self) -> float:
        return self.total_duration_seconds / self.total_matches if self.total_matches else 0.0

    @property
    def average_rounds_per_match(self) -> float:
        return self.total_rounds / self.total_matches if self.total_matches else 0.0

    @property
    def most_played_map(self) -> str | None:
        if not self.matches_per_map:
            return None
        return max(self.matches_per_map.items(), key=lambda kv: (kv[1], kv[0]))[0]


class StatisticsVisitor(MatchVisitor[MatchStatistics]):
    UNKNOWN_MAP = "ismeretlen"

    def __init__(self) -> None:
        self._stats = MatchStatistics()
        self._players: set[str] = set()
        self._maps: Counter[str] = Counter()

    def visit_match(self, match: Match) -> None:
        s = self._stats
        s.total_matches += 1
        if match.is_draw:
            s.drawn_matches += 1
        self._players.update({name_key(match.p1_name), name_key(match.p2_name)})
        self._maps[match.map_id or self.UNKNOWN_MAP] += 1

    def visit_round(self, round_: Round) -> None:
        s = self._stats
        s.total_rounds += 1
        s.total_duration_seconds += round_.duration_seconds
        for data in (round_.p1, round_.p2):
            s.total_damage += data.damage_dealt
            s.total_hits += data.hits_landed
            s.total_blocks += data.blocks_executed

    def result(self) -> MatchStatistics:
        self._stats.unique_players = len(self._players)
        self._stats.matches_per_map = dict(self._maps)
        return self._stats
