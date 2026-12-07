"""Játékosok tárolása."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.domain.player import Player, name_key
from app.persistence.tables import PlayerTable


class DuplicatePlayerError(Exception):
    pass


class PlayerRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get(self, name: str) -> Player | None:
        row = self._session.exec(select(PlayerTable).where(PlayerTable.name_key == name_key(name))).first()
        return self._to_domain(row) if row else None

    def add(self, name: str, pin_hash: str) -> Player:
        row = PlayerTable(name=name.strip(), name_key=name_key(name), pin_hash=pin_hash)
        self._session.add(row)
        try:
            self._session.commit()
        except IntegrityError as exc:  # két egyidejű regisztráció ugyanarra a névre
            self._session.rollback()
            raise DuplicatePlayerError(name) from exc
        self._session.refresh(row)
        return self._to_domain(row)

    @staticmethod
    def _to_domain(row: PlayerTable) -> Player:
        return Player(name=row.name, pin_hash=row.pin_hash, created_at=_as_utc(row.created_at))


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
