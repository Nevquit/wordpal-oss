"""HTTP CONNECT 代理隧道：SMTP 直连受限时走代理转发。

用于本地/受限网络环境下连接外部 SMTP（如 smtp.qq.com）。
生产环境直连可用时无需配置 smtp_proxy。
"""
import socket

CONNECT_TIMEOUT = 10


def proxy_connect(host: str, port: int, proxy_host: str, proxy_port: int) -> socket.socket:
    """通过 HTTP CONNECT 建立到目标 SMTP 的隧道，返回已连通的 socket。"""
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(CONNECT_TIMEOUT)
    try:
        sock.connect((proxy_host, proxy_port))
        request = "CONNECT %s:%d HTTP/1.1\r\nHost: %s:%d\r\n\r\n" % (host, port, host, port)
        sock.sendall(request.encode("ascii"))
        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = sock.recv(4096)
            if not chunk:
                raise RuntimeError("代理未返回响应")
            buf += chunk
        status_line = buf.split(b"\r\n")[0].decode("ascii", errors="replace")
        if " 200 " not in status_line and not status_line.endswith(" 200"):
            sock.close()
            raise RuntimeError("代理 CONNECT 失败: " + status_line)
        return sock
    except Exception:
        try:
            sock.close()
        except Exception:
            pass
        raise
