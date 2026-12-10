"""密码哈希与 JWT 单元测试。"""
import pytest

from app.core.errors import UnauthorizedError
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)


def test_password_hash_and_verify():
    hashed = hash_password("wordpal123")
    assert hashed != "wordpal123"
    assert verify_password("wordpal123", hashed) is True
    assert verify_password("wrongpass", hashed) is False


def test_long_password_is_supported():
    long_pw = "a" * 200
    hashed = hash_password(long_pw)
    assert verify_password(long_pw, hashed) is True


def test_access_token_payload():
    token = create_access_token("u-1", "user")
    payload = decode_token(token, "access")
    assert payload["sub"] == "u-1"
    assert payload["role"] == "user"
    assert payload["typ"] == "access"


def test_refresh_token_cannot_be_used_as_access():
    token = create_refresh_token("u-1")
    with pytest.raises(UnauthorizedError):
        decode_token(token, "access")


def test_tampered_token_rejected():
    token = create_access_token("u-1", "user")
    with pytest.raises(UnauthorizedError):
        decode_token(token + "x", "access")
