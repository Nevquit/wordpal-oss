"""TOTP 二次验证工具：RFC 6238（HMAC-SHA1 / 30 秒步 / Base32 密钥）。

仅依赖 Python 标准库，无需 pyotp：代理不稳定时不引入新依赖。
恢复码只存 SHA256 摘要，明文仅在开启时展示一次。
"""
import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

PERIOD = 30
DIGITS = 6
WINDOW = 1  # 接受前后各 1 个时间步，容忍设备时钟偏差
SECRET_BYTES = 20


def generate_secret() -> str:
    """生成 Base32 密钥（无填充），谷歌验证器可直接手动输入。"""
    return base64.b32encode(secrets.token_bytes(SECRET_BYTES)).decode("ascii").rstrip("=")


def totp_code(secret: str, timestamp: int | None = None, digits: int = DIGITS) -> str:
    """按 RFC 6238 计算指定时间戳的 TOTP 动态码。"""
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    counter = int((time.time() if timestamp is None else timestamp) // PERIOD)
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    binary = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(binary % (10**digits)).zfill(digits)


def verify_totp(
    secret: str,
    code: str,
    timestamp: int | None = None,
    window: int = WINDOW,
) -> bool:
    """校验动态码，允许前后 window 个时间步。"""
    if not secret or not code or not code.isdigit():
        return False
    now = int(time.time() if timestamp is None else timestamp)
    for delta in range(-window, window + 1):
        expected = totp_code(secret, timestamp=now + delta * PERIOD)
        if hmac.compare_digest(expected, code):
            return True
    return False


def otpauth_uri(secret: str, username: str, issuer: str = "WordPal") -> str:
    """谷歌验证器可扫描的 otpauth 链接。"""
    label = quote(f"{issuer}:{username}", safe="")
    return (
        f"otpauth://totp/{label}?secret={secret}"
        f"&issuer={quote(issuer, safe='')}&algorithm=SHA1&digits={DIGITS}&period={PERIOD}"
    )


def generate_recovery_codes(count: int = 5) -> list[str]:
    """生成一次性恢复码，格式 XXXX-XXXX（易抄写、易输入）。"""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # 去掉易混淆的 I/O/0/1
    codes = []
    while len(codes) < count:
        raw = "".join(secrets.choice(alphabet) for _ in range(8))
        code = raw[:4] + "-" + raw[4:]
        if code not in codes:
            codes.append(code)
    return codes


def hash_recovery(code: str) -> str:
    return hashlib.sha256(code.strip().upper().encode("utf-8")).hexdigest()


def verify_recovery(code: str, hashes: list[str]) -> tuple[bool, list[str]]:
    """核销一个恢复码：成功时返回剩余摘要列表（该码已移除）。"""
    target = hash_recovery(code)
    remaining = list(hashes or [])
    for i, saved in enumerate(remaining):
        if hmac.compare_digest(target, saved):
            remaining.pop(i)
            return True, remaining
    return False, remaining
