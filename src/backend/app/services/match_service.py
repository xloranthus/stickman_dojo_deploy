"""Meccsek mentése és meccselőzmények lekérdezése."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from app.domain.match import DRAW, Match, PlayerRoundStats, Side
from app.domain.player import name_key
from app.persistence.map_repository import MapRepository
from app.persistence.match_repository import (
    MatchConflictError,
    MatchRepository,
    NewMatch,
    NewMatchRound,
    NewRound,
    SavedRound,
)
from app.services.errors import InvalidInputError, MatchConflict, PlayerNotVerifiedError
from app.services.player_service import PlayerService, validate_player_name
from app.visitors.history import MatchHistory


@dataclass(frozen=True)
class SubmittedRound:
    p1_damage: int
    p1_hits: int
    p1_blocks: int
    p2_damage: int
    p2_hits: int
    p2_blocks: int
    winner: Side | None  # None = DRAW
    duration_seconds: float | None = None


@dataclass(frozen=True)
class MatchInput:
    """A ``MatchSubmission`` séma service-szintű megfelelője (a router tölti ki)."""

    p1_name: str
    p2_name: str
    rounds: list[SubmittedRound]
    match_id: str | None = None
    map_id: str | None = None
    played_at: datetime | None = None
    p1_token: str | None = None
    p2_token: str | None = None


@dataclass(frozen=True)
class RoundInput:
    """Az átmeneti, körönkénti ``MatchPayload`` service-szintű megfelelője."""

    match_id: str
    series_id: str | None
    map_id: str | None
    timestamp: datetime
    duration_seconds: float
    winner: str
    p1: PlayerRoundStats
    p2: PlayerRoundStats
    p1_token: str | None
    p2_token: str | None


class MatchService:
    def __init__(
        self,
        matches: MatchRepository,
        players: PlayerService,
        maps: MapRepository,
        require_player_tokens: bool,
    ) -> None:
        self._matches = matches
        self._players = players
        self._maps = maps
        self._require_tokens = require_player_tokens

    # ------------------------------------------------------------- teljes meccs
    def record_match(self, data: MatchInput) -> tuple[Match, bool]:
        """A meccs végén beküldött teljes meccs mentése (a csapat által megállapodott forma)."""
        p1_name, p2_name = self._validate(data.p1_name, data.p2_name, data.map_id, data.p1_token, data.p2_token)
        if not data.rounds:
            raise InvalidInputError("Egy meccsnek legalább egy köre kell legyen.")

        start = data.played_at or datetime.now(timezone.utc)
        rounds: list[NewMatchRound] = []
        offset = 0.0
        for r in data.rounds:
            duration = r.duration_seconds or 0.0
            rounds.append(NewMatchRound(
                played_at=start + timedelta(seconds=offset),
                duration_seconds=duration,
                winner=r.winner,
                p1=PlayerRoundStats(p1_name, "", r.p1_damage, r.p1_hits, r.p1_blocks, 0.0),
                p2=PlayerRoundStats(p2_name, "", r.p2_damage, r.p2_hits, r.p2_blocks, 0.0),
            ))
            offset += duration
        new = NewMatch(
            match_key=data.match_id or str(uuid.uuid4()),
            map_id=data.map_id,
            p1_name=p1_name,
            p2_name=p2_name,
            rounds=rounds,
        )
        return self._matches.add_match(new)

    # ------------------------------------------------- átmeneti: körönkénti mentés
    def record_round(self, data: RoundInput) -> SavedRound:
        p1_name, p2_name = self._validate(data.p1.name, data.p2.name, data.map_id, data.p1_token, data.p2_token)
        winner = self._resolve_winner(data.winner, p1_name, p2_name)

        new = NewRound(
            match_key=data.series_id or data.match_id,
            round_key=data.match_id,
            map_id=data.map_id,
            played_at=data.timestamp,
            duration_seconds=data.duration_seconds,
            winner=winner,
            p1=_with_name(data.p1, p1_name),
            p2=_with_name(data.p2, p2_name),
        )
        try:
            return self._matches.add_round(new)
        except MatchConflictError as exc:
            raise MatchConflict("Ehhez a sorozathoz más játékosok tartoznak.") from exc

    def history(self, player: str | None = None) -> MatchHistory:
        history = MatchHistory(self._matches.list_matches())
        return history.for_player(player) if player else history

    def list_matches(self, player: str | None = None, limit: int = 50) -> list[Match]:
        return list(self.history(player))[:limit]

    def _validate(
        self, p1: str, p2: str, map_id: str | None, p1_token: str | None, p2_token: str | None
    ) -> tuple[str, str]:
        p1_name = validate_player_name(p1)
        p2_name = validate_player_name(p2)
        if name_key(p1_name) == name_key(p2_name):
            raise InvalidInputError("A két játékos neve nem lehet ugyanaz.")
        if map_id is not None and not self._maps.exists(map_id):
            raise InvalidInputError(f"Ismeretlen pálya: {map_id}")
        if self._require_tokens:
            for name, token in ((p1_name, p1_token), (p2_name, p2_token)):
                if not self._players.is_token_valid(name, token):
                    raise PlayerNotVerifiedError(f"'{name}' nincs PIN-nel igazolva.")
        return p1_name, p2_name

    @staticmethod
    def _resolve_winner(winner: str, p1_name: str, p2_name: str) -> Side | None:
        key = name_key(winner)
        if key == DRAW:
            return None
        if key == name_key(p1_name):
            return Side.P1
        if key == name_key(p2_name):
            return Side.P2
        raise InvalidInputError("A 'winner' mező a két játékos egyike vagy 'draw' lehet.")


def _with_name(stats: PlayerRoundStats, name: str) -> PlayerRoundStats:
    return PlayerRoundStats(
        name=name,
        color=stats.color,
        damage_dealt=stats.damage_dealt,
        hits_landed=stats.hits_landed,
        blocks_executed=stats.blocks_executed,
        remaining_hp=stats.remaining_hp,
    )
