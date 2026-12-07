"""Játékosnevek lefoglalása és ellenőrzése PIN-nel (regisztráció nélkül)."""
from __future__ import annotations

from dataclasses import dataclass

from app.domain.match import DRAW
from app.domain.player import Player, name_key
from app.persistence.player_repository import DuplicatePlayerError, PlayerRepository
from app.security import LoginThrottle, hash_pin, is_valid_pin, issue_token, verify_pin, verify_token
from app.services.errors import (
    InvalidInputError,
    InvalidPinError,
    PlayerAlreadyExistsError,
    PlayerNotFoundError,
)

MAX_NAME_LENGTH = 20


def validate_player_name(name: str) -> str:
    cleaned = name.strip()
    if not cleaned or len(cleaned) > MAX_NAME_LENGTH:
        raise InvalidInputError(f"A név 1–{MAX_NAME_LENGTH} karakter hosszú lehet.")
    if name_key(cleaned) == DRAW:
        raise InvalidInputError(f"A(z) '{DRAW}' név foglalt (a döntetlent jelöli).")
    return cleaned


@dataclass(frozen=True)
class VerifiedPlayer:
    name: str
    token: str


class PlayerService:
    def __init__(self, repository: PlayerRepository, secret_key: str, throttle: LoginThrottle) -> None:
        self._repo = repository
        self._secret = secret_key
        self._throttle = throttle

    def register(self, name: str, pin: str) -> Player:
        cleaned = validate_player_name(name)
        if not is_valid_pin(pin):
            raise InvalidInputError("A PIN pontosan 4 számjegy legyen.")
        if self._repo.get(cleaned) is not None:
            raise PlayerAlreadyExistsError("Ez a név már foglalt.")
        try:
            return self._repo.add(cleaned, hash_pin(pin))
        except DuplicatePlayerError as exc:
            raise PlayerAlreadyExistsError("Ez a név már foglalt.") from exc

    def verify(self, name: str, pin: str) -> VerifiedPlayer:
        cleaned = validate_player_name(name)
        key = name_key(cleaned)
        self._throttle.check(key)
        player = self._repo.get(cleaned)
        if player is None:
            raise PlayerNotFoundError("Nincs ilyen nevű játékos. Előbb foglald le a nevet.")
        if not verify_pin(pin, player.pin_hash):
            self._throttle.record_failure(key)
            raise InvalidPinError("Hibás PIN.")
        self._throttle.record_success(key)
        return VerifiedPlayer(name=player.name, token=issue_token(self._secret, key))

    def is_token_valid(self, name: str, token: str | None) -> bool:
        return verify_token(self._secret, name_key(name), token)
