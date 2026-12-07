"""Visitor minta – *Client*: a visitorok futtatása a meccselőzményeken.

A service nem tudja, hogyan számol a ranglista vagy a statisztika,
csak kiválasztja a megfelelő visitort, és átadja a ``MatchHistory``-nak.
"""
from __future__ import annotations

from app.domain.player import PlayerStat
from app.persistence.match_repository import MatchRepository
from app.visitors.history import MatchHistory
from app.visitors.leaderboard import LeaderboardVisitor
from app.visitors.statistics import MatchStatistics, StatisticsVisitor


class StatsService:
    def __init__(self, matches: MatchRepository) -> None:
        self._matches = matches

    def _history(self) -> MatchHistory:
        return MatchHistory(self._matches.list_matches())

    def leaderboard(self, limit: int = 10) -> list[PlayerStat]:
        return self._history().accept(LeaderboardVisitor())[:limit]

    def statistics(self) -> MatchStatistics:
        return self._history().accept(StatisticsVisitor())
