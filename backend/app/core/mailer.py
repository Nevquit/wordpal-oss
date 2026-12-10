"""邮箱验证码发送：标准库 SMTP，零新增依赖。

SMTP 配置来自 mail_runtime（环境变量，或管理后台页面保存后由数据库覆盖）；
未配置发信主机时发送失败，由调用方向用户提示，不回显验证码。
"""
import smtplib
from email.header import Header
from email.mime.text import MIMEText

from app.core.mail_runtime import MailSettings, runtime
from app.core.smtp_proxy import proxy_connect

__all__ = ["runtime", "MailSettings", "send_text", "send_text_detailed", "send_verification_code"]

last_error: str = ""  # 最近一次发信的错误详情，供管理后台展示


def send_text_detailed(email: str, subject: str, text: str) -> tuple[bool, str]:
    """通用纯文本发信，返回 (是否成功, 错误详情)。未配置主机返回 (False, '')。"""
    global last_error
    cfg = runtime.current()
    if not cfg.host:
        last_error = ""
        return False, ""
    msg = MIMEText(text, "plain", "utf-8")
    msg["Subject"] = Header(subject, "utf-8")
    msg["From"] = cfg.sender
    msg["To"] = email
    try:
        if cfg.proxy:
            # 直连受限：先建立 CONNECT 隧道，再让 smtplib 直接绑定该 socket
            ph, _, pp = cfg.proxy.partition(":")
            proxy_port = int(pp or 7897)
            tunnel = proxy_connect(cfg.host, cfg.port, ph.strip(), proxy_port)
            if cfg.use_tls:
                smtp = smtplib.SMTP(timeout=10)
                smtp.sock = tunnel
                smtp.ehlo()
                smtp.starttls()
                smtp.ehlo()
            else:
                import ssl as _ssl
                tls_sock = _ssl.create_default_context().wrap_socket(tunnel, server_hostname=cfg.host)
                smtp = smtplib.SMTP_SSL(timeout=10)
                smtp.sock = tls_sock
                smtp.ehlo()
        elif cfg.use_tls:
            smtp = smtplib.SMTP(cfg.host, cfg.port, timeout=10)
            smtp.starttls()
        else:
            smtp = smtplib.SMTP_SSL(cfg.host, cfg.port, timeout=10)
        try:
            if cfg.user:
                smtp.login(cfg.user, cfg.password)
            smtp.sendmail(cfg.sender, [email], msg.as_string())
        finally:
            try:
                smtp.quit()
            except Exception:
                pass
        last_error = ""
        return True, ""
    except Exception as e:
        # 错误信息回传给管理后台展示，便于排查授权码/端口/加密方式配置错误。
        last_error = "{}: {}".format(type(e).__name__, str(e))[:300]
        return False, last_error


def send_text(email: str, subject: str, text: str) -> bool:
    """兼容旧调用：只返回是否成功。"""
    ok, _ = send_text_detailed(email, subject, text)
    return ok


def send_verification_code(email: str, code: str, purpose: str) -> bool:
    """发送验证码；未配置 SMTP 时返回 False。"""
    cfg = runtime.current()
    label = "绑定邮箱" if purpose == "bind" else "找回密码"
    text = (
        f"你的词伴 WordPal {label}验证码是：{code}\n"
        f"验证码 {cfg.code_ttl_minutes} 分钟内有效，请勿转发给他人。\n"
        "若非本人操作，请忽略此邮件。"
    )
    return send_text(email, f"词伴 WordPal {label}验证码", text)
