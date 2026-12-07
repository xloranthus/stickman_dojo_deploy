"""A Visitor minta tesztjei – nem kell hozzá se FastAPI, se adatbázis."""
from __future__ import annotations

from app.domain.match import Match, Round, Side
from app.visitors import LeaderboardVisitor, MatchHistory, MatchVisitor, StatisticsVisitor
from tests.factories import make_match


class RecordingVisitor(MatchVisitor[list[str]]):
    """Csak felírja, milyen sorrendben hívódtak a visit metódusok."""

    def __init__(self) -> None:
        self.calls: list[str] = []

    def visit_match(self, match: Match) -> None:
        self.calls.append(f"match:{match.match_id}")

    def visit_round(self, round_: Round) -> None:
        self.calls.append(f"round:{round_.round_id}")

    def result(self) -> list[str]:
        return self.calls


def test_double_dispatch_visits_match_then_its_rounds():
    m = make_match("Kristof", "Bence", [Side.P1, Side.P2], match_id="m1")
    calls = MatchHistory([m]).accept(RecordingVisitor())
    assert calls == ["match:m1", "round:r-Kristof-Bence-0", "round:r-Kristof-Bence-1"]


def test_match_winner_is_decided_by_round_wins():
    assert make_match("A", "B", [Side.P1, Side.P1, Side.P2]).winner is Side.P1
    assert make_match("A", "B", [Side.P1, Side.P2]).winner is None
    assert make_match("A", "B", [None]).is_draw


def test_leaderboard_counts_wins_draws_losses_and_round_stats():
    history = MatchHistory([
        make_match("Kristof", "Bence", [Side.P1], match_id="1"),
        make_match("Kristof", "Bence", [Side.P2, Side.P2], match_id="2"),
        make_match("Bence", "Kristof", [None], match_id="3"),
        make_match("kristof", "Anna", [Side.P1], match_id="4"),  # kisbetűvel is ugyanaz a játékos
    ])
    board = {s.name.casefold(): s for s in history.accept(LeaderboardVisitor())}

    k = board["kristof"]
    assert (k.matches_played, k.wins, k.draws, k.losses) == (4, 2, 1, 1)
    assert k.win_rate == 0.5
    assert k.rounds_played == 5 and k.rounds_won == 2

    b = board["bence"]
    assert (b.wins, b.draws, b.losses) == (1, 1, 1)
    assert b.rounds_played == 4  # 1 + 2 + 1 kör a három közös meccsből


def test_leaderboard_is_sorted_by_wins_then_win_rate():
    history = MatchHistory([
        make_match("A", "B", [Side.P1], match_id="1"),
        make_match("A", "C", [Side.P1], match_id="2"),
        make_match("C", "B", [Side.P1], match_id="3"),
    ])
    names = [s.name for s in history.accept(LeaderboardVisitor())]
    assert names == ["A", "C", "B"]


def test_statistics_visitor_on_same_structure():
    history = MatchHistory([
        make_match("A", "B", [Side.P1, Side.P2, Side.P1], match_id="1", map_id="erdo"),
        make_match("A", "C", [None], match_id="2", map_id="erdo"),
        make_match("B", "C", [Side.P2], match_id="3", map_id=None),
    ])
    s = history.accept(StatisticsVisitor())
    assert s.total_matches == 3
    assert s.total_rounds == 5
    assert s.drawn_matches == 1
    assert s.unique_players == 3
    assert s.matches_per_map == {"erdo": 2, "ismeretlen": 1}
    assert s.most_played_map == "erdo"
    assert s.total_damage == 5 * (10 + 5)
    assert s.average_rounds_per_match == 5 / 3


def test_empty_history():
    assert MatchHistory([]).accept(LeaderboardVisitor()) == []
    stats = MatchHistory([]).accept(StatisticsVisitor())
    assert stats.total_matches == 0 and stats.average_match_duration_seconds == 0.0


def test_for_player_filters_history():
    history = MatchHistory([make_match("A", "B", [Side.P1]), make_match("C", "D", [Side.P1])])
    assert len(history.for_player("a")) == 1


def test_new_report_needs_only_a_new_visitor_class():
    """A leírás 6. pontjának példája: új kimutatás a domain osztályok módosítása nélkül."""
    from collections import Counter, defaultdict

    class MapWinsVisitor(MatchVisitor[dict[str, dict[str, int]]]):
        def __init__(self) -> None:
            self._wins: defaultdict[str, Counter[str]] = defaultdict(Counter)

        def visit_match(self, match: Match) -> None:
            if match.winner_name:
                self._wins[match.map_id or "ismeretlen"][match.winner_name] += 1

        def visit_round(self, round_: Round) -> None:
            pass

        def result(self) -> dict[str, dict[str, int]]:
            return {map_id: dict(c) for map_id, c in self._wins.items()}

    history = MatchHistory([
        make_match("A", "B", [Side.P1], match_id="1", map_id="lava"),
        make_match("A", "B", [Side.P2], match_id="2", map_id="lava"),
        make_match("A", "B", [None], match_id="3", map_id="hegy"),
    ])
    assert history.accept(MapWinsVisitor()) == {"lava": {"A": 1, "B": 1}}
