from __future__ import annotations

from fastapi import APIRouter, Depends

from app.dependencies import get_map_service
from app.domain.game_map import GameMap
from app.schemas.maps import CanvasOut, MapOut, MapSummaryOut, PlatformOut, PointOut, SpawnOut
from app.services.map_service import MapService

router = APIRouter(prefix="/maps", tags=["maps"])


@router.get("", response_model=list[MapSummaryOut])
def list_maps(service: MapService = Depends(get_map_service)) -> list[MapSummaryOut]:
    """A pályaválasztó listája."""
    return [MapSummaryOut(id=m.id, name=m.name, theme=m.theme) for m in service.list_maps()]


@router.get("/{map_id}", response_model=MapOut)
def get_map(map_id: str, service: MapService = Depends(get_map_service)) -> MapOut:
    """Egy pálya teljes elrendezése (platformok, kezdőpozíciók), amit az Arena betölthet."""
    return _to_out(service.get_map(map_id))


def _to_out(m: GameMap) -> MapOut:
    return MapOut(
        id=m.id,
        name=m.name,
        theme=m.theme,
        canvas=CanvasOut(width=m.canvas_width, height=m.canvas_height),
        platforms=[PlatformOut(x=p.x, y=p.y, width=p.width, height=p.height) for p in m.platforms],
        spawn=SpawnOut(p1=PointOut(x=m.p1_spawn.x, y=m.p1_spawn.y), p2=PointOut(x=m.p2_spawn.x, y=m.p2_spawn.y)),
    )
