"""Visitor minta – a *Visitor* szerep (absztrakt látogató).

Minden konkrét visitor egy-egy kimutatást számol ugyanabból a
meccs–kör szerkezetből. Új kimutatáshoz elég egy új alosztályt írni,
a ``Match`` és ``Round`` osztályokhoz nem kell hozzányúlni.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import TYPE_CHECKING, Generic, TypeVar

if TYPE_CHECKING:
    from app.domain.match import Match, Round

T = TypeVar("T")


class MatchVisitor(ABC, Generic[T]):
    """Absztrakt látogató: elemtípusonként egy ``visit_*`` metódus."""

    @abstractmethod
    def visit_match(self, match: "Match") -> None:
        """Egy meccs (sorozat) szintű adatainak feldolgozása."""

    @abstractmethod
    def visit_round(self, round_: "Round") -> None:
        """Egy kör szintű adatainak feldolgozása."""

    @abstractmethod
    def result(self) -> T:
        """A bejárás végén összegyűjtött eredmény."""
