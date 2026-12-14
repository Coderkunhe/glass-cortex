"""FastAPI 依赖注入——引擎生命周期管理。

引擎在 lifespan 中创建一次并存于 app.state，每次请求通过 get_engines()/get_settings() 获取。
"""

from __future__ import annotations

import os
import secrets
from typing import Any

from fastapi import Depends, HTTPException, Request

from api.rate_limit import require_rate_limit
from src.bootstrap import EngineBundle

ENGINES_KEY = "engines"
SETTINGS_KEY = "settings"


async def get_engines(request: Request) -> EngineBundle:
    """FastAPI 依赖注入：从 app.state 获取 7 引擎具名元组。

    EngineBundle 向后兼容位置解包——现有 router 无需改动。
    """
    engines = getattr(request.app.state, ENGINES_KEY, None)
    if engines is None:
        raise RuntimeError("引擎未初始化——lifespan 启动可能失败。请检查 data/ 目录是否存在且可写。")
    return engines  # type: ignore[no-any-return]  # Starlette app.state is untyped


async def get_settings(request: Request) -> Any:
    """FastAPI 依赖注入：从 app.state 获取 Settings 单例。"""
    settings = getattr(request.app.state, SETTINGS_KEY, None)
    if settings is None:
        raise RuntimeError("app.state 中 Settings 未初始化。")
    return settings


def require_api_key(request: Request) -> None:
    """管理/写端点认证——校验 ``X-API-Key`` header 与环境变量 ``GLASSCORTEX_API_KEY``。

    Fail-open 语义：``GLASSCORTEX_API_KEY`` 未设置（空）时认证禁用、直接放行——
    本地开发与现有测试无需携带 key。设置后，受保护端点必须携带匹配的
    ``X-API-Key``，否则返回 401。比较用 ``secrets.compare_digest`` 常量时间，
    防时序侧信道。

    Phase 73 Batch 1：X-API-Key 认证，单管理员无用户体系场景下的最简方案。
    """
    expected = os.environ.get("GLASSCORTEX_API_KEY", "")
    if not expected:
        return  # 认证未启用（fail-open）
    provided = request.headers.get("X-API-Key", "")
    if not secrets.compare_digest(provided.encode("utf-8"), expected.encode("utf-8")):
        raise HTTPException(status_code=401, detail="缺少或无效的 X-API-Key")


def is_guest(request: Request) -> bool:
    """判断请求是否为访客——认证已启用且未携带有效 ``X-API-Key``。

    Fail-open 语义与 ``require_api_key`` 一致：``GLASSCORTEX_API_KEY`` 未设置
    时返回 False（无访客概念，本地开发与现有测试全量持久化）。设置后，
    未携带或携带错误 key → True（访客），``/chat`` 据此跳过 facts/episode 落库，
    防污染共享画像 ``data/default/memory.db``。

    Phase 73 Batch 3：访客不持久化的判定谓词（与 Batch 1 的认证门禁复用同一
    env + 常量时间比较，不重复维护两套 key 语义）。
    """
    expected = os.environ.get("GLASSCORTEX_API_KEY", "")
    if not expected:
        return False
    provided = request.headers.get("X-API-Key", "")
    return not secrets.compare_digest(provided.encode("utf-8"), expected.encode("utf-8"))


# 模块级单例以满足 B008 规范（默认参数不能含 Depends()）。
# 必须在引用函数定义之后声明。
EnginesDep = Depends(get_engines)
SettingsDep = Depends(get_settings)
ApiKeyDep = Depends(require_api_key)
RateLimitDep = Depends(require_rate_limit)
