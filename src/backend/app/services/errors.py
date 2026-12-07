"""Üzleti hibák. A ``main.py`` egyetlen handlerrel alakítja őket HTTP válasszá."""
from __future__ import annotations


class DomainError(Exception):
    status_code = 400

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class InvalidInputError(DomainError):
    status_code = 422


class PlayerNotFoundError(DomainError):
    status_code = 404


class PlayerAlreadyExistsError(DomainError):
    status_code = 409


class InvalidPinError(DomainError):
    status_code = 401


class TooManyAttemptsError(DomainError):
    status_code = 429


class PlayerNotVerifiedError(DomainError):
    status_code = 403


class MatchConflict(DomainError):
    status_code = 409


class MapNotFoundError(DomainError):
    status_code = 404
