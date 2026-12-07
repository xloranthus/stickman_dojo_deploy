"""PIN hash-elés és játékos-token kezelés (csak a Python standard könyvtárral).

* A PIN-t soha nem tároljuk nyíltan: ``hashlib.scrypt`` + véletlen salt.
* Sikeres PIN-ellenőrzés után a játékos kap egy tokent (HMAC-SHA256 a
  névből a ``SECRET_KEY``-jel). A frontend ezt küldi a meccs mentésekor,
  így a backend tudja, hogy a név tényleg a játékosé.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import threading
import time

from app.services.errors import TooManyAttemptsError

PIN_PATTERN = re.compile(r"^\d{4}$")

_SCRYPT_N = 2**14
_SCRYPT_R = 8
_SCRYPT_P = 1
_DKLEN = 32


def is_valid_pin(pin: str) -> bool:
    return bool(PIN_PATTERN.fullmatch(pin))


def hash_pin(pin: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.scrypt(pin.encode(), salt=salt, n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P, dklen=_DKLEN)
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${salt.hex()}${digest.hex()}"


def verify_pin(pin: str, stored: str) -> bool:
    try:
        algo, n, r, p, salt_hex, digest_hex = stored.split("$")
        if algo != "scrypt":
            return False
        digest = hashlib.scrypt(
            pin.encode(), salt=bytes.fromhex(salt_hex), n=int(n), r=int(r), p=int(p), dklen=len(digest_hex) // 2
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest.hex(), digest_hex)


def issue_token(secret_key: str, player_key: str) -> str:
    return hmac.new(secret_key.encode(), player_key.encode(), hashlib.sha256).hexdigest()


def verify_token(secret_key: str, player_key: str, token: str | None) -> bool:
    if not token:
        return False
    return hmac.compare_digest(issue_token(secret_key, player_key), token)


class LoginThrottle:
    """Egyszerű próbálkozás-korlát: 5 rossz PIN után 5 percig zárolva a név.

    Memóriában tárol (folyamatonként), ami egy ingyenes, egypéldányos
    Render szolgáltatásnál elég.
    """

    def __init__(self, max_failures: int = 5, lock_seconds: int = 300, clock=time.monotonic) -> None:
        self.max_failures = max_failures
        self.lock_seconds = lock_seconds
        self._clock = clock
        self._failures: dict[str, int] = {}
        self._locked_until: dict[str, float] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        with self._lock:
            until = self._locked_until.get(key)
            if until is None:
                return
            if self._clock() < until:
                raise TooManyAttemptsError("Túl sok hibás PIN. Próbáld újra pár perc múlva.")
            self._locked_until.pop(key, None)
            self._failures.pop(key, None)

    def record_failure(self, key: str) -> None:
        with self._lock:
            count = self._failures.get(key, 0) + 1
            self._failures[key] = count
            if count >= self.max_failures:
                self._locked_until[key] = self._clock() + self.lock_seconds

    def record_success(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)
            self._locked_until.pop(key, None)
