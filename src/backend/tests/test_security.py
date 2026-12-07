from __future__ import annotations

import pytest

from app.config import normalize_database_url
from app.security import hash_pin, is_valid_pin, issue_token, verify_pin, verify_token
from app.services.errors import TooManyAttemptsError
from app.security import LoginThrottle


def test_pin_hash_roundtrip_and_salting():
    h1, h2 = hash_pin("1234"), hash_pin("1234")
    assert h1 != h2  # véletlen salt
    assert verify_pin("1234", h1)
    assert not verify_pin("4321", h1)
    assert "1234" not in h1


def test_verify_pin_rejects_garbage():
    assert not verify_pin("1234", "nem-hash")


@pytest.mark.parametrize("pin,ok", [("0000", True), ("1234", True), ("123", False), ("12345", False), ("12a4", False)])
def test_pin_format(pin, ok):
    assert is_valid_pin(pin) is ok


def test_tokens():
    token = issue_token("secret", "kristof")
    assert verify_token("secret", "kristof", token)
    assert not verify_token("secret", "bence", token)
    assert not verify_token("other", "kristof", token)
    assert not verify_token("secret", "kristof", None)


def test_login_throttle_locks_and_unlocks():
    now = [0.0]
    t = LoginThrottle(max_failures=3, lock_seconds=60, clock=lambda: now[0])
    for _ in range(3):
        t.check("k")
        t.record_failure("k")
    with pytest.raises(TooManyAttemptsError):
        t.check("k")
    now[0] = 61
    t.check("k")  # lejárt a zárolás


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("postgres://u:p@h/db", "postgresql+psycopg://u:p@h/db"),
        ("postgresql://u:p@h/db?sslmode=require", "postgresql+psycopg://u:p@h/db?sslmode=require"),
        ("postgresql+psycopg://u:p@h/db", "postgresql+psycopg://u:p@h/db"),
        ("sqlite:///./x.db", "sqlite:///./x.db"),
    ],
)
def test_normalize_database_url(raw, expected):
    assert normalize_database_url(raw) == expected
