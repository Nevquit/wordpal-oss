"""TOTP 算法单测：RFC 6238 标准向量 + 恢复码一次性核销。"""
import base64

from app.core.totp import (
    generate_secret,
    generate_recovery_codes,
    hash_recovery,
    otpauth_uri,
    totp_code,
    verify_recovery,
    verify_totp,
)


def test_rfc6238_known_vectors():
    """RFC 6238 附录 B：密钥为 ASCII '12345678901234567890' 的 SHA1 向量。"""
    secret = base64.b32encode(b"12345678901234567890").decode()
    # (时间戳秒, 8 位动态码)
    vectors = [
        (59, "94287082"),
        (1111111109, "07081804"),
        (1111111111, "14050471"),
        (1234567890, "89005924"),
        (2000000000, "69279037"),
    ]
    for ts, expected in vectors:
        assert totp_code(secret, timestamp=ts, digits=8) == expected, ts
    assert totp_code(secret, timestamp=59, digits=6) == "287082"


def test_generate_secret_is_base32_and_unique():
    a, b = generate_secret(), generate_secret()
    assert a != b
    assert len(a) >= 16
    base64.b32decode(a + "=" * (-len(a) % 8))


def test_verify_totp_window_accepts_adjacent_steps():
    secret = generate_secret()
    now = 1_700_000_000
    code = totp_code(secret, timestamp=now)
    assert verify_totp(secret, code, timestamp=now) is True
    assert verify_totp(secret, code, timestamp=now + 30) is True
    assert verify_totp(secret, code, timestamp=now - 30) is True
    assert verify_totp(secret, code, timestamp=now + 90) is False
    assert verify_totp(secret, "000000", timestamp=now) is False


def test_otpauth_uri_contains_issuer_and_secret():
    secret = generate_secret()
    uri = otpauth_uri(secret, "admin", issuer="WordPal")
    assert uri.startswith("otpauth://totp/")
    assert "secret=" + secret in uri
    assert "issuer=WordPal" in uri


def test_recovery_codes_single_use():
    codes = generate_recovery_codes(5)
    assert len(codes) == 5 and len(set(codes)) == 5
    hashes = [hash_recovery(c) for c in codes]
    ok, remaining = verify_recovery(codes[0], hashes)
    assert ok is True and len(remaining) == 4
    ok2, remaining2 = verify_recovery(codes[0], remaining)
    assert ok2 is False and len(remaining2) == 4
    ok3, remaining3 = verify_recovery(codes[1], remaining)
    assert ok3 is True and len(remaining3) == 3
