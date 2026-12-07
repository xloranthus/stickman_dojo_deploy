"""Teszt segédfüggvények domain objektumok gyártásához."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.domain.match import Match, PlayerRoundStats, Round, Side

BASE_TIME = datetime(2026, 11, 15, 12, 0, tzinfo=timezone.utc)


def make_round(
    p1: str, p2: str, winner: Side | None, *, idx: int = 0, damage=(10, 5), hits=(3, 2), blocks=(1, 4), duration=30.0
) -> Round:
    return Round(
        round_id=f"r-{p1}-{p2}-{idx}",
        played_at=BASE_TIME + timedelta(minutes=idx),
        duration_seconds=duration,
        p1=PlayerRoundStats(p1, "#4caf50", damage[0], hits[0], blocks[0], 50.0),
        p2=PlayerRoundStats(p2, "#f44336", damage[1], hits[1], blocks[1], 0.0),
        winner=winner,
    )


def make_match(p1: str, p2: str, winners: list[Side | None], *, match_id: str | None = None, map_id: str | None = "dojo") -> Match:
    return Match(
        match_id=match_id or f"m-{p1}-{p2}-{len(winners)}",
        p1_name=p1,
        p2_name=p2,
        map_id=map_id,
        rounds=[make_round(p1, p2, w, idx=i) for i, w in enumerate(winners)],
    )
