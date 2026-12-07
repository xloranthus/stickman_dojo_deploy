from __future__ import annotations

from app.schemas.common import CamelModel


class PlatformOut(CamelModel):
    x: int
    y: int
    width: int
    height: int


class PointOut(CamelModel):
    x: int
    y: int


class SpawnOut(CamelModel):
    p1: PointOut
    p2: PointOut


class CanvasOut(CamelModel):
    width: int
    height: int


class MapSummaryOut(CamelModel):
    id: str
    name: str
    theme: dict[str, str]


class MapOut(MapSummaryOut):
    canvas: CanvasOut
    platforms: list[PlatformOut]
    spawn: SpawnOut
