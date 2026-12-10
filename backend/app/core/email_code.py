"""邮箱验证码生成与哈希（标准库，零新增依赖）。"""
import hashlib
import secrets


def generate_code() -> str:
    """生成 6 位数字验证码。"""
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_code(code: str, email: str, purpose: str) -> str:
    """验证码加盐哈希后入库，数据库不存明文。"""
    raw = f"{code}|{email}|{purpose}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def verify_code(code: str, email: str, purpose: str, code_hash: str) -> bool:
    return secrets.compare_digest(hash_code(code, email, purpose), code_hash)
