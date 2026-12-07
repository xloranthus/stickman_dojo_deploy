"""Pályák kiszolgálása."""
from __future__ import annotations

from app.domain.game_map import GameMap
from app.persistence.map_repository import MapRepository
from app.services.errors import MapNotFoundError


class MapService:
    def __init__(self, repository: MapRepository) -> None:
        self._repo = repository

    def list_maps(self) -> list[GameMap]:
        return self._repo.list()

    def get_map(self, map_id: str) -> GameMap:
        game_map = self._repo.get(map_id)
        if game_map is None:
            raise MapNotFoundError(f"Nincs ilyen pálya: {map_id}")
        return game_map
