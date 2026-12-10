"""事件 Worker 占位：M4 接入 Outbox 投递与积分结算。

当前仅提供可运行的常驻循环，避免 docker-compose 启动失败；
不处理任何业务数据，不修改任何数据库状态。
"""
import time

POLL_INTERVAL_SECONDS = 5


def main() -> None:
    while True:
        # M4: 轮询 event_outbox 中 status=pending 的事件并投递/结算积分
        time.sleep(POLL_INTERVAL_SECONDS)


if __name__ == "__main__":
    main()
