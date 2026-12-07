"""Visitor minta – az *Element* szerep.

Minden olyan domain osztály, amelyet egy ``MatchVisitor`` bejárhat,
ezt az absztrakt osztályt valósítja meg. Az ``accept`` metódus a
dupla diszpécselés első lépése: az elem maga dönti el, hogy a visitor
melyik ``visit_*`` metódusát hívja meg (``visit_match`` vagy ``visit_round``).
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

if TYPE_CHECKING:  # csak típusellenőrzéshez, így nincs körkörös import
    from app.visitors.base import MatchVisitor


class Visitable(ABC):
    @abstractmethod
    def accept(self, visitor: "MatchVisitor") -> None:
        """Átadja magát a visitornak a típusának megfelelő visit metóduson keresztül."""
