"""A pályaadatok (app/data/maps.json) ellenőrzése – nem kell hozzá se FastAPI, se adatbázis."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

MAPS = json.loads((Path(__file__).resolve().parent.parent / "app" / "data" / "maps.json").read_text(encoding="utf-8"))
WIDTH, HEIGHT = MAPS["canvas"]["width"], MAPS["canvas"]["height"]
GROUND_Y = HEIGHT - 30
FIGHTER_HEIGHT = 76  # a frontend Fighter.height értéke


@pytest.mark.parametrize("game_map", MAPS["maps"], ids=lambda m: m["id"])
def test_every_map_has_full_width_ground(game_map):
    assert any(p["y"] == GROUND_Y and p["x"] <= 0 and p["x"] + p["width"] >= WIDTH for p in game_map["platforms"])


@pytest.mark.parametrize("game_map", MAPS["maps"], ids=lambda m: m["id"])
def test_floating_platforms_leave_room_above_the_ground(game_map):
    """A talajon álló harcos feje (GROUND_Y - 76) nem érhet bele egyetlen platformba sem."""
    for p in game_map["platforms"]:
        if p["y"] == GROUND_Y:
            continue
        assert p["y"] + p["height"] <= GROUND_Y - FIGHTER_HEIGHT, p
        assert 0 <= p["x"] and p["x"] + p["width"] <= WIDTH, p


@pytest.mark.parametrize("game_map", MAPS["maps"], ids=lambda m: m["id"])
def test_fighter_fits_between_stacked_platforms(game_map):
    """Ha két platform egymás fölött van (a harcos szélességével számolva átfednek),
    az alsón álló harcos feje nem érhet bele a felsőbe."""
    fighter_width = 34  # a frontend Fighter.width értéke
    platforms = [p for p in game_map["platforms"] if p["y"] != GROUND_Y]
    for upper in platforms:
        for lower in platforms:
            above = upper["y"] + upper["height"] <= lower["y"]
            overlap = (upper["x"] < lower["x"] + lower["width"] + fighter_width
                       and lower["x"] < upper["x"] + upper["width"] + fighter_width)
            if above and overlap:
                assert lower["y"] - (upper["y"] + upper["height"]) >= FIGHTER_HEIGHT, (upper, lower)
