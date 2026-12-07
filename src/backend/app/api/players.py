from __future__ import annotations

from fastapi import APIRouter, Depends, status

from app.dependencies import get_player_service
from app.schemas.players import PlayerCredentials, PlayerOut, VerifiedPlayerOut
from app.services.player_service import PlayerService

router = APIRouter(prefix="/players", tags=["players"])


@router.post("", status_code=status.HTTP_201_CREATED, response_model=PlayerOut)
def register_player(body: PlayerCredentials, service: PlayerService = Depends(get_player_service)) -> PlayerOut:
    """Név lefoglalása PIN-nel. 409, ha a név már foglalt."""
    player = service.register(body.name, body.pin)
    return PlayerOut(name=player.name, created_at=player.created_at)


@router.post("/verify", response_model=VerifiedPlayerOut)
def verify_player(body: PlayerCredentials, service: PlayerService = Depends(get_player_service)) -> VerifiedPlayerOut:
    """Név + PIN ellenőrzése. Siker esetén tokent ad, amit a meccs mentésekor kell küldeni.

    404: nincs ilyen név · 401: hibás PIN · 429: túl sok próbálkozás
    """
    verified = service.verify(body.name, body.pin)
    return VerifiedPlayerOut(name=verified.name, token=verified.token)
