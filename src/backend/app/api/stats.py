"""Ranglista és statisztika – mindkettő egy-egy visitorral készül (lásd ``app/visitors``)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.dependencies import get_stats_service
from app.schemas.stats import PlayerStatOut, StatisticsOut
from app.services.stats_service import StatsService

router = APIRouter(tags=["stats"])


@router.get("/leaderboard", response_model=list[PlayerStatOut])
def get_leaderboard(
    limit: int = Query(default=10, ge=1, le=100),
    service: StatsService = Depends(get_stats_service),
) -> list[PlayerStatOut]:
    return [
        PlayerStatOut(
            rank=i,
            name=s.name,
            matches_played=s.matches_played,
            wins=s.wins,
            draws=s.draws,
            losses=s.losses,
            win_rate=round(s.win_rate, 4),
            rounds_played=s.rounds_played,
            rounds_won=s.rounds_won,
            damage_dealt=s.damage_dealt,
            hits_landed=s.hits_landed,
            blocks_executed=s.blocks_executed,
        )
        for i, s in enumerate(service.leaderboard(limit), start=1)
    ]


@router.get("/statistics", response_model=StatisticsOut)
def get_statistics(service: StatsService = Depends(get_stats_service)) -> StatisticsOut:
    s = service.statistics()
    return StatisticsOut(
        total_matches=s.total_matches,
        total_rounds=s.total_rounds,
        drawn_matches=s.drawn_matches,
        unique_players=s.unique_players,
        total_duration_seconds=round(s.total_duration_seconds, 2),
        average_match_duration_seconds=round(s.average_match_duration_seconds, 2),
        average_rounds_per_match=round(s.average_rounds_per_match, 2),
        total_damage=s.total_damage,
        total_hits=s.total_hits,
        total_blocks=s.total_blocks,
        matches_per_map=s.matches_per_map,
        most_played_map=s.most_played_map,
    )
