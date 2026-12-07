"""FastAPI dependency injection: kérésenként egy adatbázis-session,
erre épülnek a repositoryk, azokra a service-ek."""
from __future__ import annotations

from collections.abc import Iterator

from fastapi import Depends, Request
from sqlmodel import Session

from app.config import Settings
from app.persistence.map_repository import MapRepository
from app.persistence.match_repository import MatchRepository
from app.persistence.player_repository import PlayerRepository
from app.services.map_service import MapService
from app.services.match_service import MatchService
from app.security import LoginThrottle
from app.services.player_service import PlayerService
from app.services.stats_service import StatsService


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_session(request: Request) -> Iterator[Session]:
    with Session(request.app.state.engine) as session:
        yield session


def get_map_repository() -> MapRepository:
    return MapRepository.from_file()


def get_player_service(
    request: Request,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> PlayerService:
    throttle: LoginThrottle = request.app.state.login_throttle
    return PlayerService(PlayerRepository(session), settings.secret_key, throttle)


def get_match_service(
    session: Session = Depends(get_session),
    players: PlayerService = Depends(get_player_service),
    maps: MapRepository = Depends(get_map_repository),
    settings: Settings = Depends(get_settings),
) -> MatchService:
    return MatchService(MatchRepository(session), players, maps, settings.require_player_tokens)


def get_stats_service(session: Session = Depends(get_session)) -> StatsService:
    return StatsService(MatchRepository(session))


def get_map_service(maps: MapRepository = Depends(get_map_repository)) -> MapService:
    return MapService(maps)
