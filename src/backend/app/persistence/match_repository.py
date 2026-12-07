"""Meccsek és körök tárolása, átalakítás domain objektumokká."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from app.domain.match import Match, PlayerRoundStats, Round, Side
from app.persistence.tables import MatchTable, RoundTable


class MatchConflictError(Exception):
    """Egy meglévő sorozathoz más játékosnevekkel érkezett kör."""


@dataclass(frozen=True)
class NewRound:
    """Egy mentendő kör adatai (a service tölti ki a kérésből)."""

    match_key: str
    round_key: str
    map_id: str | None
    played_at: datetime
    duration_seconds: float
    winner: Side | None
    p1: PlayerRoundStats
    p2: PlayerRoundStats


@dataclass(frozen=True)
class NewMatchRound:
    played_at: datetime
    duration_seconds: float
    winner: Side | None
    p1: PlayerRoundStats
    p2: PlayerRoundStats


@dataclass(frozen=True)
class NewMatch:
    """Egy teljes, a meccs végén egyben beküldött meccs."""

    match_key: str
    map_id: str | None
    p1_name: str
    p2_name: str
    rounds: list[NewMatchRound]


@dataclass(frozen=True)
class SavedRound:
    round_db_id: int
    match_db_id: int
    created: bool  # False, ha ugyanez a kör már korábban el lett mentve


def _to_utc(dt: datetime) -> datetime:
    """Időzónás UTC időpont; az időzóna nélküli értéket UTC-nek tekintjük."""
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


class MatchRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    # ------------------------------------------------------------------ írás
    def add_match(self, new: NewMatch) -> tuple[Match, bool]:
        """Egy teljes meccs mentése egyetlen tranzakcióban.

        Visszaadja a mentett meccset és azt, hogy most jött-e létre (False, ha ez a
        ``match_key`` már létezett – így ugyanaz a meccs kétszer elküldve sem duplikálódik).
        """
        existing = self._find_match(new.match_key)
        if existing is not None:
            return self._load(existing), False

        match_row = MatchTable(match_key=new.match_key, map_id=new.map_id, p1_name=new.p1_name, p2_name=new.p2_name)
        self._session.add(match_row)
        try:
            self._session.flush()  # match_row.id kell a körökhöz
            for index, r in enumerate(new.rounds, start=1):
                self._session.add(self._round_row(f"{new.match_key}:{index}", match_row.id, r.played_at,
                                                  r.duration_seconds, r.winner, r.p1, r.p2))
            self._session.commit()
        except IntegrityError:  # ugyanaz a meccs párhuzamosan kétszer érkezett
            self._session.rollback()
            existing = self._find_match(new.match_key)
            if existing is None:
                raise
            return self._load(existing), False
        self._session.refresh(match_row)
        return self._load(match_row), True

    def _find_match(self, match_key: str) -> MatchTable | None:
        return self._session.exec(select(MatchTable).where(MatchTable.match_key == match_key)).first()

    def _load(self, match_row: MatchTable) -> Match:
        rounds = self._session.exec(
            select(RoundTable).where(RoundTable.match_id == match_row.id).order_by(col(RoundTable.played_at), col(RoundTable.id))
        ).all()
        return self._to_domain(match_row, list(rounds))

    @staticmethod
    def _round_row(round_key: str, match_id: int, played_at: datetime, duration: float,
                   winner: Side | None, p1: PlayerRoundStats, p2: PlayerRoundStats) -> RoundTable:
        return RoundTable(
            round_key=round_key,
            match_id=match_id,
            played_at=_to_utc(played_at),
            duration_seconds=duration,
            winner_side=winner.value if winner else None,
            p1_color=p1.color, p1_damage=p1.damage_dealt, p1_hits=p1.hits_landed,
            p1_blocks=p1.blocks_executed, p1_remaining_hp=p1.remaining_hp,
            p2_color=p2.color, p2_damage=p2.damage_dealt, p2_hits=p2.hits_landed,
            p2_blocks=p2.blocks_executed, p2_remaining_hp=p2.remaining_hp,
        )

    def add_round(self, new: NewRound) -> SavedRound:
        existing = self._find_round(new.round_key)
        if existing is not None:
            return SavedRound(existing.id, existing.match_id, created=False)

        match_row = self._get_or_create_match(new)
        if (match_row.p1_name.casefold(), match_row.p2_name.casefold()) != (
            new.p1.name.casefold(),
            new.p2.name.casefold(),
        ):
            raise MatchConflictError(new.match_key)

        row = self._round_row(new.round_key, match_row.id, new.played_at, new.duration_seconds,
                              new.winner, new.p1, new.p2)
        self._session.add(row)
        try:
            self._session.commit()
        except IntegrityError:  # ugyanaz a kör párhuzamosan kétszer érkezett
            self._session.rollback()
            existing = self._find_round(new.round_key)
            if existing is None:
                raise
            return SavedRound(existing.id, existing.match_id, created=False)
        self._session.refresh(row)
        return SavedRound(row.id, row.match_id, created=True)

    def _find_round(self, round_key: str) -> RoundTable | None:
        return self._session.exec(select(RoundTable).where(RoundTable.round_key == round_key)).first()

    def _get_or_create_match(self, new: NewRound) -> MatchTable:
        stmt = select(MatchTable).where(MatchTable.match_key == new.match_key)
        row = self._session.exec(stmt).first()
        if row is not None:
            return row
        row = MatchTable(match_key=new.match_key, map_id=new.map_id, p1_name=new.p1.name, p2_name=new.p2.name)
        self._session.add(row)
        try:
            self._session.commit()
        except IntegrityError:
            self._session.rollback()
            row = self._session.exec(stmt).first()
            if row is None:
                raise
            return row
        self._session.refresh(row)
        return row

    # ---------------------------------------------------------------- olvasás
    def list_matches(self) -> list[Match]:
        """Az összes meccs a köreivel, a legújabb elöl."""
        match_rows = self._session.exec(select(MatchTable).order_by(col(MatchTable.created_at).desc())).all()
        if not match_rows:
            return []
        round_rows = self._session.exec(
            select(RoundTable)
            .where(col(RoundTable.match_id).in_([m.id for m in match_rows]))
            .order_by(col(RoundTable.played_at), col(RoundTable.id))
        ).all()
        rounds_by_match: dict[int, list[RoundTable]] = defaultdict(list)
        for r in round_rows:
            rounds_by_match[r.match_id].append(r)
        return [self._to_domain(m, rounds_by_match.get(m.id, [])) for m in match_rows]

    @staticmethod
    def _to_domain(m: MatchTable, rounds: list[RoundTable]) -> Match:
        def stats(r: RoundTable, side: str, name: str) -> PlayerRoundStats:
            return PlayerRoundStats(
                name=name,
                color=getattr(r, f"{side}_color"),
                damage_dealt=getattr(r, f"{side}_damage"),
                hits_landed=getattr(r, f"{side}_hits"),
                blocks_executed=getattr(r, f"{side}_blocks"),
                remaining_hp=getattr(r, f"{side}_remaining_hp"),
            )

        return Match(
            match_id=m.match_key,
            p1_name=m.p1_name,
            p2_name=m.p2_name,
            map_id=m.map_id,
            rounds=[
                Round(
                    round_id=r.round_key,
                    played_at=_to_utc(r.played_at),
                    duration_seconds=r.duration_seconds,
                    p1=stats(r, "p1", m.p1_name),
                    p2=stats(r, "p2", m.p2_name),
                    winner=Side(r.winner_side) if r.winner_side else None,
                )
                for r in rounds
            ],
        )
