"""ÁTMENETI végpont: körönkénti mentés a mostani ``MatchController`` számára.

A csapat megállapodása szerint a frontend a meccs végén egyszer küldi el a teljes
meccset (``POST /api/v1/matches``). Amíg a ``MatchController`` át nem áll erre, ez a
végpont fogadja a minden kör végén küldött ``MatchPayload``-ot, így addig sem vész el adat.
Ha a frontend átállt, ez a fájl és a ``MatchService.record_round`` törölhető.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, status

from app.dependencies import get_match_service
from app.domain.match import PlayerRoundStats
from app.schemas.matches import MatchPayload, MatchRecord, PlayerMatchData
from app.services.match_service import MatchService, RoundInput

router = APIRouter(prefix="/rounds", tags=["rounds (átmeneti)"])


def _stats(p: PlayerMatchData) -> PlayerRoundStats:
    return PlayerRoundStats(
        name=p.name,
        color=p.color,
        damage_dealt=p.damage_dealt,
        hits_landed=p.hits_landed,
        blocks_executed=p.blocks_executed,
        remaining_hp=p.remaining_hp,
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=MatchRecord)
def create_round(payload: MatchPayload, service: MatchService = Depends(get_match_service)) -> MatchRecord:
    """Egy lejátszott kör mentése. Ugyanaz a ``matchId`` másodszorra nem duplikálódik."""
    saved = service.record_round(
        RoundInput(
            match_id=payload.match_id,
            series_id=payload.series_id,
            map_id=payload.map_id,
            timestamp=payload.timestamp,
            duration_seconds=payload.duration_seconds,
            winner=payload.winner,
            p1=_stats(payload.players.p1),
            p2=_stats(payload.players.p2),
            p1_token=payload.players.p1.token,
            p2_token=payload.players.p2.token,
        )
    )
    return MatchRecord(
        id=saved.round_db_id,
        match_id=payload.match_id,
        series_id=payload.series_id or payload.match_id,
        timestamp=payload.timestamp,
        winner=payload.winner,
        duration_seconds=payload.duration_seconds,
        created=saved.created,
    )
