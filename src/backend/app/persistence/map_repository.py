"""Pályák betöltése a ``app/data/maps.json`` fájlból.

A pályák játéktartalom, nem felhasználói adat, ezért a repóban,
verziókezelve vannak, nem az adatbázisban. Csak olvasható.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from app.domain.game_map import GameMap, PlatformSpec, SpawnPoint

MAPS_FILE = Path(__file__).resolve().parent.parent / "data" / "maps.json"


class MapRepository:
    def __init__(self, maps: list[GameMap]) -> None:
        self._maps = {m.id: m for m in maps}
        self._order = [m.id for m in maps]

    @classmethod
    def from_file(cls, path: Path = MAPS_FILE) -> "MapRepository":
        return cls(_load_maps(str(path)))

    def list(self) -> list[GameMap]:
        return [self._maps[i] for i in self._order]

    def get(self, map_id: str) -> GameMap | None:
        return self._maps.get(map_id)

    def exists(self, map_id: str) -> bool:
        return map_id in self._maps


@lru_cache(maxsize=4)
def _load_maps(path: str) -> list[GameMap]:
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    width, height = raw["canvas"]["width"], raw["canvas"]["height"]
    return [
        GameMap(
            id=m["id"],
            name=m["name"],
            canvas_width=width,
            canvas_height=height,
            platforms=tuple(PlatformSpec(**p) for p in m["platforms"]),
            p1_spawn=SpawnPoint(**m["spawn"]["p1"]),
            p2_spawn=SpawnPoint(**m["spawn"]["p2"]),
            theme=dict(m.get("theme", {})),
        )
        for m in raw["maps"]
    ]
