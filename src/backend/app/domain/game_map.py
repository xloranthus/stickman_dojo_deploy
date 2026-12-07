"""Pálya (map) domain osztályok.

A koordináták logikai canvas pixelek (alapból 800 × 450), ugyanúgy,
ahogy a frontend ``Arena`` és ``Platform`` osztályai használják őket.
"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class PlatformSpec:
    x: int
    y: int
    width: int
    height: int


@dataclass(frozen=True)
class SpawnPoint:
    x: int
    y: int


@dataclass(frozen=True)
class GameMap:
    id: str
    name: str
    canvas_width: int
    canvas_height: int
    platforms: tuple[PlatformSpec, ...]
    p1_spawn: SpawnPoint
    p2_spawn: SpawnPoint
    theme: dict[str, str] = field(default_factory=dict)
