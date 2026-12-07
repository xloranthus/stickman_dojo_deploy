from __future__ import annotations

from app.schemas.common import CamelModel


class PlayerStatOut(CamelModel):
    rank: int
    name: str
    matches_played: int
    wins: int
    draws: int
    losses: int
    win_rate: float
    rounds_played: int
    rounds_won: int
    damage_dealt: int
    hits_landed: int
    blocks_executed: int


class StatisticsOut(CamelModel):
    total_matches: int
    total_rounds: int
    drawn_matches: int
    unique_players: int
    total_duration_seconds: float
    average_match_duration_seconds: float
    average_rounds_per_match: float
    total_damage: int
    total_hits: int
    total_blocks: int
    matches_per_map: dict[str, int]
    most_played_map: str | None
