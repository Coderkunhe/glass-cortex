"""体验层 LLM 交互端点限流——按客户端 IP 的内存滑动窗口。

Phase 73 Batch 2：访客无 key 即可调 `/chat`、`/documents/ask`、`/planner/*`
等 LLM 生成端点，无限刷会烧爆账单。此模块提供 ``require_rate_limit`` 依赖，
按 IP 在 60 秒滑动窗口内限流，超限返回 429。

已知限制（单管理员博客规模可接受）：
- 内存态——进程重启即清零，不做分布式协调。
- ``_hits`` 随唯一 IP 数增长（空 deque 不回收），无 LRU 淘汰。
- 依赖 ``X-Forwarded-For`` 时存在伪造绕过的可能——限流是反滥用非安全边界。
"""

from __future__ import annotations

import os
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

# ── 滑动窗口状态：IP → 请求时间戳队列 ──────────────────────────
# sync 端点在线程池运行，多线程会同时触碰此 dict，故用全局锁保护。
_hits: dict[str, deque[float]] = defaultdict(deque)
_lock = threading.Lock()

# 滑动窗口长度（秒）
_WINDOW_SECONDS = 60.0


def _client_ip(request: Request) -> str:
    """解析客户端 IP——反代场景优先 ``X-Forwarded-For`` 首地址。

    直连时回退 ``request.client.host``；两者都缺失时返回 ``"unknown"``
    （同一 unknown 桶共享限额，保守起见不放过）。
    """
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client is not None:
        return request.client.host
    return "unknown"


def require_rate_limit(request: Request) -> None:
    """限流依赖——按客户端 IP 滑动窗口防刷。

    Fail-open 语义：``RATE_LIMIT_RPM`` 未设置、非法或 ≤0 时**限流禁用**、
    直接放行（与 Batch 1 的 ``require_api_key`` 一致，本地开发与现有测试无感）。
    设置后，同一 IP 在 60 秒窗口内超过 N 次请求 → ``HTTPException(429)``，
    走 ``api/main.py`` 现有 ``http_exception_handler`` 统一错误信封。

    Args:
        request: 当前请求，用于提取客户端 IP。

    Raises:
        HTTPException: 429，当同 IP 在窗口内请求数已达上限。
    """
    rpm_raw = os.environ.get("RATE_LIMIT_RPM", "")
    if not rpm_raw:
        return  # 限流未启用（fail-open）
    try:
        limit = int(rpm_raw)
    except ValueError:
        return  # 非法配置视为禁用
    if limit <= 0:
        return

    key = _client_ip(request)
    now = time.monotonic()

    with _lock:
        window_hits = _hits[key]
        # 清理窗口外的旧时间戳
        while window_hits and now - window_hits[0] > _WINDOW_SECONDS:
            window_hits.popleft()
        if len(window_hits) >= limit:
            raise HTTPException(status_code=429, detail="请求过于频繁，请稍后再试")
        window_hits.append(now)


def _reset_rate_limiter() -> None:
    """清空限流状态——测试隔离用（autouse fixture 前后调用）。"""
    with _lock:
        _hits.clear()
