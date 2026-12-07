from __future__ import annotations

from fastapi import APIRouter, Depends, Query, status

from app.dependencies import get_match_service
from app.domain.match import DRAW, Match, Side
from app.schemas.matches import MatchCreated, MatchSubmission, MatchSummaryOut, RoundOut, RoundResult, RoundScores
from app.services.match_service import MatchInput, MatchService, SubmittedRound

router = APIRouter(prefix="/matches", tags=["matches"])


_RESULT_TO_SIDE = {RoundResult.P1_WON: Side.P1, RoundResult.P2_WON: Side.P2, RoundResult.DRAW: None}


@router.post("", status_code=status.HTTP_201_CREATED, response_model=MatchCreated)
def create_match(body: MatchSubmission, service: MatchService = Depends(get_match_service)) -> MatchCreated:
    """Egy teljes meccs mentése: a frontend a meccs végén egyszer küldi el a két nevet és a köröket.

    Ha a ``matchId`` meg van adva, ugyanaz a meccs másodszorra nem duplikálódik (``created: false``).
    """
    match, created = service.record_match(
        MatchInput(
            p1_name=body.p1_name,
            p2_name=body.p2_name,
            rounds=[
                SubmittedRound(
                    p1_damage=r.p1.damage, p1_hits=r.p1.hits, p1_blocks=r.p1.blocks,
                    p2_damage=r.p2.damage, p2_hits=r.p2.hits, p2_blocks=r.p2.blocks,
                    winner=_RESULT_TO_SIDE[r.result],
                    duration_seconds=r.duration_seconds,
                )
                for r in body.rounds
            ],
            match_id=body.match_id,
            map_id=body.map_id,
            played_at=body.played_at,
            p1_token=body.p1_token,
            p2_token=body.p2_token,
        )
    )
    return MatchCreated(
        match_id=match.match_id,
        p1_name=match.p1_name,
        p2_name=match.p2_name,
        winner=match.winner_name or DRAW,
        round_wins=RoundScores(p1=match.round_wins(Side.P1), p2=match.round_wins(Side.P2)),
        rounds_played=len(match.rounds),
        created=created,
    )


@router.get("", response_model=list[MatchSummaryOut])
def list_matches(
    player: str | None = Query(default=None, max_length=20, description="Csak ennek a játékosnak a meccsei"),
    limit: int = Query(default=50, ge=1, le=200),
    service: MatchService = Depends(get_match_service),
) -> list[MatchSummaryOut]:
    """Meccselőzmények, a legújabb elöl (pl. ki mikor kit vert meg)."""
    return [_summary(m) for m in service.list_matches(player, limit)]


def _summary(m: Match) -> MatchSummaryOut:
    return MatchSummaryOut(
        series_id=m.match_id,
        map_id=m.map_id,
        p1_name=m.p1_name,
        p2_name=m.p2_name,
        winner=m.winner_name or DRAW,
        round_wins=RoundScores(p1=m.round_wins(Side.P1), p2=m.round_wins(Side.P2)),
        rounds=[
            RoundOut(
                round_id=r.round_id,
                played_at=r.played_at,
                duration_seconds=r.duration_seconds,
                winner=r.winner_name or DRAW,
            )
            for r in m.rounds
        ],
        started_at=m.started_at,
        duration_seconds=m.duration_seconds,
    )
