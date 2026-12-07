"""Visitor minta – *ConcreteVisitor*: ranglista készítése.

``List[Match]`` → ``List[PlayerStat]``: játékosonként győzelmek,
döntetlenek, vereségek, győzelmi arány, plusz a körökből összegzett
sebzés, találat és blokk.
"""
from __future__ import annotations

from app.domain.match import Match, Round, Side
from app.domain.player import PlayerStat, name_key
from app.visitors.base import MatchVisitor


class LeaderboardVisitor(MatchVisitor[list[PlayerStat]]):
    def __init__(self) -> None:
        # kulcs: kisbetűs név, így "Kristóf" és "kristóf" egy sor
        self._stats: dict[str, PlayerStat] = {}

    def _stat(self, name: str) -> PlayerStat:
        key = name_key(name)
        stat = self._stats.get(key)
        if stat is None:
            stat = self._stats[key] = PlayerStat(name=name.strip())
        return stat

    # meccs szint: győzelem / döntetlen / vereség
    def visit_match(self, match: Match) -> None:
        winner = match.winner
        for side in (Side.P1, Side.P2):
            stat = self._stat(match.name_of(side))
            stat.matches_played += 1
            if winner is None:
                stat.draws += 1
            elif winner is side:
                stat.wins += 1
            else:
                stat.losses += 1

    # kör szint: megnyert körök és harci statisztikák
    def visit_round(self, round_: Round) -> None:
        for side in (Side.P1, Side.P2):
            data = round_.stats_for(side)
            stat = self._stat(data.name)
            stat.rounds_played += 1
            if round_.winner is side:
                stat.rounds_won += 1
            stat.damage_dealt += data.damage_dealt
            stat.hits_landed += data.hits_landed
            stat.blocks_executed += data.blocks_executed

    def result(self) -> list[PlayerStat]:
        """Sorrend: győzelmek, győzelmi arány, kevesebb vereség, majd név szerint."""
        return sorted(
            self._stats.values(),
            key=lambda s: (-s.wins, -s.win_rate, s.losses, s.name.casefold()),
        )
