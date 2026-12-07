"""Visitor minta – *ObjectStructure*: a bejárandó meccsek gyűjteménye.

A kliens (``StatsService``) nem maga iterál a meccseken, hanem a
``MatchHistory``-nak adja át a visitort, ami minden meccsen meghívja
az ``accept``-et, majd visszaadja a visitor eredményét.
"""
from __future__ import annotations

from collections.abc import Iterable, Iterator
from typing import TypeVar

from app.domain.match import Match
from app.visitors.base import MatchVisitor

T = TypeVar("T")


class MatchHistory:
    def __init__(self, matches: Iterable[Match]) -> None:
        self._matches = list(matches)

    def accept(self, visitor: MatchVisitor[T]) -> T:
        for match in self._matches:
            match.accept(visitor)
        return visitor.result()

    def for_player(self, player_name: str) -> "MatchHistory":
        """Csak azok a meccsek, amelyekben az adott játékos részt vett."""
        return MatchHistory(m for m in self._matches if m.involves(player_name))

    def __iter__(self) -> Iterator[Match]:
        return iter(self._matches)

    def __len__(self) -> int:
        return len(self._matches)
