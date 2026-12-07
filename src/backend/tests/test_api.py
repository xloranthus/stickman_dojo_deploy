"""Végpont tesztek in-memory SQLite adatbázissal (FastAPI + SQLModel kell hozzá)."""
from __future__ import annotations

import uuid

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("sqlmodel")

from fastapi.testclient import TestClient  # noqa: E402

from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402


def make_client(**overrides) -> TestClient:
    # in-memory SQLite; a StaticPool miatt minden kérés ugyanazt az adatbázist látja
    settings = Settings(database_url="sqlite:///:memory:", secret_key="test-secret", **overrides)
    return TestClient(create_app(settings))


@pytest.fixture
def client():
    with make_client() as c:
        yield c


def payload(p1="Kristof", p2="Bence", winner="Kristof", **extra) -> dict:
    """Az átmeneti, körönkénti forma: pontosan ez, amit a mostani MatchController küld."""
    body = {
        "matchId": str(uuid.uuid4()),
        "timestamp": "2026-11-15T12:00:00.000Z",
        "durationSeconds": 42.5,
        "winner": winner,
        "players": {
            "p1": {"name": p1, "color": "#4caf50", "damageDealt": 30, "hitsLanded": 6, "blocksExecuted": 2, "remainingHp": 40},
            "p2": {"name": p2, "color": "#f44336", "damageDealt": 12, "hitsLanded": 3, "blocksExecuted": 5, "remainingHp": 0},
        },
        "currentSeriesScore": {"p1": 1, "p2": 0},
    }
    body.update(extra)
    return body


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_post_round_with_current_frontend_payload(client):
    r = client.post("/api/v1/rounds", json=payload())
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["winner"] == "Kristof" and body["created"] is True
    assert body["seriesId"] == body["matchId"]


def test_same_round_is_not_saved_twice(client):
    p = payload()
    assert client.post("/api/v1/rounds", json=p).json()["created"] is True
    assert client.post("/api/v1/rounds", json=p).json()["created"] is False
    assert client.get("/api/v1/statistics").json()["totalRounds"] == 1


def test_rounds_with_series_id_form_one_match(client):
    series = "series-1"
    client.post("/api/v1/rounds", json=payload(winner="Kristof", seriesId=series, mapId="erdo"))
    client.post("/api/v1/rounds", json=payload(winner="Bence", seriesId=series, mapId="erdo"))
    client.post("/api/v1/rounds", json=payload(winner="Kristof", seriesId=series, mapId="erdo"))
    matches = client.get("/api/v1/matches").json()
    assert len(matches) == 1
    m = matches[0]
    assert m["winner"] == "Kristof" and m["roundWins"] == {"p1": 2, "p2": 1} and len(m["rounds"]) == 3


def test_leaderboard_and_statistics(client):
    client.post("/api/v1/rounds", json=payload(winner="Kristof"))
    client.post("/api/v1/rounds", json=payload(winner="Bence"))
    client.post("/api/v1/rounds", json=payload(winner="draw"))
    client.post("/api/v1/rounds", json=payload(p2="Anna", winner="Kristof"))

    board = client.get("/api/v1/leaderboard").json()
    assert board[0]["name"] == "Kristof" and board[0]["rank"] == 1
    assert (board[0]["wins"], board[0]["draws"], board[0]["losses"]) == (2, 1, 1)
    assert board[0]["winRate"] == 0.5

    stats = client.get("/api/v1/statistics").json()
    assert stats["totalMatches"] == 4 and stats["drawnMatches"] == 1 and stats["uniquePlayers"] == 3


def test_match_history_filter(client):
    client.post("/api/v1/rounds", json=payload())
    client.post("/api/v1/rounds", json=payload(p1="Anna", p2="Zoli", winner="Zoli"))
    assert len(client.get("/api/v1/matches", params={"player": "anna"}).json()) == 1


@pytest.mark.parametrize(
    "body",
    [
        payload(p1="Same", p2="same", winner="Same"),
        payload(winner="Valaki"),
        payload(p1="draw", winner="Bence"),
        payload(mapId="nincs-ilyen"),
    ],
)
def test_invalid_payloads(client, body):
    assert client.post("/api/v1/rounds", json=body).status_code == 422


def test_player_register_verify_flow(client):
    assert client.post("/api/v1/players", json={"name": "Kristof", "pin": "1234"}).status_code == 201
    assert client.post("/api/v1/players", json={"name": "kristof", "pin": "9999"}).status_code == 409
    assert client.post("/api/v1/players", json={"name": "Bence", "pin": "12"}).status_code == 422

    ok = client.post("/api/v1/players/verify", json={"name": "KRISTOF", "pin": "1234"})
    assert ok.status_code == 200 and ok.json()["token"]
    assert client.post("/api/v1/players/verify", json={"name": "Kristof", "pin": "0000"}).status_code == 401
    assert client.post("/api/v1/players/verify", json={"name": "Senki", "pin": "0000"}).status_code == 404


def test_too_many_wrong_pins(client):
    client.post("/api/v1/players", json={"name": "Kristof", "pin": "1234"})
    for _ in range(5):
        client.post("/api/v1/players/verify", json={"name": "Kristof", "pin": "0000"})
    r = client.post("/api/v1/players/verify", json={"name": "Kristof", "pin": "1234"})
    assert r.status_code == 429


def submission(p1="Kristof", p2="Bence", results=("P1_WON",), **extra) -> dict:
    """A csapat által megállapodott forma: egy teljes meccs a meccs végén."""
    body = {
        "p1Name": p1,
        "p2Name": p2,
        "rounds": [
            {"p1": {"damage": 30, "hits": 6, "blocks": 2}, "p2": {"damage": 12, "hits": 3, "blocks": 5}, "result": r}
            for r in results
        ],
    }
    body.update(extra)
    return body


def test_submit_whole_match(client):
    r = client.post("/api/v1/matches", json=submission(results=("P1_WON", "P2_WON", "P1_WON"), mapId="lava"))
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["winner"] == "Kristof" and body["roundWins"] == {"p1": 2, "p2": 1}
    assert body["roundsPlayed"] == 3 and body["created"] is True

    m = client.get("/api/v1/matches").json()
    assert len(m) == 1 and m[0]["mapId"] == "lava" and len(m[0]["rounds"]) == 3


def test_submitted_matches_feed_the_visitor_leaderboard(client):
    client.post("/api/v1/matches", json=submission(results=("P1_WON", "P1_WON")))
    client.post("/api/v1/matches", json=submission(results=("P2_WON",)))
    client.post("/api/v1/matches", json=submission(results=("P1_WON", "P2_WON")))  # döntetlen meccs
    client.post("/api/v1/matches", json=submission(results=("DRAW",)))

    board = {s["name"]: s for s in client.get("/api/v1/leaderboard").json()}
    k = board["Kristof"]
    assert (k["wins"], k["losses"], k["draws"]) == (1, 1, 2)
    assert (k["damageDealt"], k["hitsLanded"], k["blocksExecuted"]) == (30 * 6, 6 * 6, 2 * 6)
    assert board["Bence"]["blocksExecuted"] == 5 * 6


def test_same_match_id_is_not_saved_twice(client):
    body = submission(matchId="meccs-1")
    assert client.post("/api/v1/matches", json=body).json()["created"] is True
    again = client.post("/api/v1/matches", json=body)
    assert again.status_code == 201 and again.json()["created"] is False
    assert client.get("/api/v1/statistics").json()["totalMatches"] == 1


@pytest.mark.parametrize(
    "body",
    [
        submission(p1="Same", p2="same"),
        submission(results=()),
        submission(results=("P3_WON",)),
        submission(mapId="nincs-ilyen"),
        {"p1Name": "A", "p2Name": "B", "rounds": [{"p1": {"damage": -1, "hits": 0, "blocks": 0},
                                                    "p2": {"damage": 0, "hits": 0, "blocks": 0}, "result": "DRAW"}]},
    ],
)
def test_invalid_submissions(client, body):
    assert client.post("/api/v1/matches", json=body).status_code == 422


def test_tokens_required_when_enabled():
    with make_client(require_player_tokens=True) as c:
        for name in ("Kristof", "Bence"):
            c.post("/api/v1/players", json={"name": name, "pin": "1234"})
        assert c.post("/api/v1/rounds", json=payload()).status_code == 403

        t1 = c.post("/api/v1/players/verify", json={"name": "Kristof", "pin": "1234"}).json()["token"]
        t2 = c.post("/api/v1/players/verify", json={"name": "Bence", "pin": "1234"}).json()["token"]
        body = payload()
        body["players"]["p1"]["token"] = t1
        body["players"]["p2"]["token"] = t2
        assert c.post("/api/v1/rounds", json=body).status_code == 201

        assert c.post("/api/v1/matches", json=submission()).status_code == 403
        assert c.post("/api/v1/matches", json=submission(p1Token=t1, p2Token=t2)).status_code == 201


def test_maps(client):
    maps = client.get("/api/v1/maps").json()
    assert [m["id"] for m in maps] == ["dojo", "erdo", "hegy", "varos", "lava", "sivatag"]
    dojo = client.get("/api/v1/maps/dojo").json()
    assert dojo["canvas"] == {"width": 800, "height": 450}
    assert dojo["platforms"][0] == {"x": 0, "y": 420, "width": 800, "height": 30}
    assert client.get("/api/v1/maps/nincs").status_code == 404


def test_cors_allows_configured_origin_only(client):
    ok = client.options("/api/v1/leaderboard", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    bad = client.options("/api/v1/leaderboard", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in bad.headers
