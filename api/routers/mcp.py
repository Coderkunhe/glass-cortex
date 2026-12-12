"""MCP 工具调用端点——工具注册表 + 工具调用（Phase 71）。

自研轻量「MCP 结构」模拟：用 FastAPI 端点模拟 MCP 协议的两个核心概念——
工具注册表（list tools）与工具调用（call tool）。零 mcp 依赖，底层直接
封装 ``RecallEngine.recall()``（记忆召回）与 ``DocumentRetriever.search()``
（文档检索）。照 RAG grounding 先例，工具调用决策在管线内，不进 LLM 黑盒。
"""

from __future__ import annotations

import math
from typing import Any

from fastapi import APIRouter, HTTPException

from api.dependencies import EnginesDep
from api.schemas import McpToolCallRequest, McpToolCallResponse, McpToolInfo
from src.rag import DocumentRetriever, DocumentStore, get_document_index

router = APIRouter(prefix="/mcp", tags=["mcp"])


# ── 工具注册表 ────────────────────────────────────────────────────────

TOOL_REGISTRY: list[McpToolInfo] = [
    McpToolInfo(
        name="memory_search",
        description="语义检索用户的记忆库——查找与查询相关的对话轮次与结构化事实。",
        inputSchema={
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "语义检索查询文本"},
                "top_k": {
                    "type": "integer",
                    "description": "最大召回条目数",
                    "default": 5,
                },
                "threshold": {
                    "type": "number",
                    "description": "最低相关性分数阈值",
                    "default": 0.1,
                },
                "strengthen": {
                    "type": "boolean",
                    "description": "是否增强召回强度",
                    "default": True,
                },
            },
            "required": ["query"],
        },
    ),
    McpToolInfo(
        name="document_search",
        description="检索用户上传的外部文档库——返回与查询相关的文档切块。",
        inputSchema={
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "检索查询文本"},
                "top_k": {
                    "type": "integer",
                    "description": "最大返回片段数",
                    "default": 5,
                },
                "threshold": {
                    "type": "number",
                    "description": "最低相似度阈值",
                    "default": 0.2,
                },
            },
            "required": ["query"],
        },
    ),
]


@router.get("/tools", response_model=list[McpToolInfo])
def list_tools() -> list[McpToolInfo]:
    """返回 MCP 工具注册表——服务端暴露的工具清单及 JSON Schema。"""
    return TOOL_REGISTRY


@router.post("/call", response_model=McpToolCallResponse)
def call_tool(
    body: McpToolCallRequest,
    engines: Any = EnginesDep,
) -> McpToolCallResponse:
    """调用指定工具——内部路由到记忆召回或文档检索。"""
    if body.tool_name == "memory_search":
        return _call_memory_search(body.arguments, engines)
    if body.tool_name == "document_search":
        return _call_document_search(body.arguments, engines)
    raise HTTPException(status_code=404, detail=f"未知工具: {body.tool_name}")


def _require_query(arguments: dict[str, Any], tool_name: str) -> str:
    """提取并校验必填的 query 参数——缺失或空串返回 422。"""
    query = arguments.get("query")
    if not isinstance(query, str) or not query.strip():
        raise HTTPException(status_code=422, detail=f"{tool_name} 缺少必填参数 query")
    return query


def _bounded_int(arguments: dict[str, Any], key: str, default: int, lo: int, hi: int) -> int:
    """提取整数参数并夹取到 [lo, hi]，非法值回退默认。"""
    raw = arguments.get(key, default)
    try:
        value = int(raw)
    except (TypeError, ValueError):
        value = default
    return max(lo, min(hi, value))


def _bounded_float(arguments: dict[str, Any], key: str, default: float) -> float:
    """提取浮点参数并夹取到 [0.0, 1.0]，非法/非有限值回退默认。

    防呆：``float("nan")`` / ``float("inf")`` 均能成功解析，但 ``min(1.0, nan)``
    会返回 1.0（最松阈值）——NaN 静默放宽到最松阈值是安全缺陷，须用
    ``math.isfinite`` 显式拒绝非有限值（Phase 71 审查发现）。
    """
    raw = arguments.get(key, default)
    try:
        value = float(raw)
    except (TypeError, ValueError):
        value = default
    if not math.isfinite(value):
        value = default
    return max(0.0, min(1.0, value))


def _bounded_bool(arguments: dict[str, Any], key: str, default: bool) -> bool:
    """提取布尔参数——区分真布尔值与字符串 "true"/"false"，非法回退默认。

    防呆：``bool("false")`` 恒为 ``True``，若把字符串直接喂给 ``bool()``，
    客户端传 ``"strengthen": "false"`` 会被静默篡改成 True（Phase 71 审查发现）。
    """
    raw = arguments.get(key, default)
    if isinstance(raw, bool):
        return raw
    if isinstance(raw, str):
        lowered = raw.strip().lower()
        if lowered in {"true", "1", "yes", "on"}:
            return True
        if lowered in {"false", "0", "no", "off"}:
            return False
    return default


def _call_memory_search(arguments: dict[str, Any], engines: Any) -> McpToolCallResponse:
    """调用 memory_search 工具——语义召回记忆，返回 episode/fact 行。"""
    _store, _idx, recall, _forget, _chat, _ledger, _planner = engines
    query = _require_query(arguments, "memory_search")
    top_k = _bounded_int(arguments, "top_k", 5, 1, 50)
    threshold = _bounded_float(arguments, "threshold", 0.1)
    strengthen = _bounded_bool(arguments, "strengthen", True)

    try:
        items = recall.recall(query=query, top_k=top_k, threshold=threshold, strengthen=strengthen)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"memory_search 失败: {exc}") from exc

    return McpToolCallResponse(tool_name="memory_search", count=len(items), result=list(items))


def _call_document_search(arguments: dict[str, Any], engines: Any) -> McpToolCallResponse:
    """调用 document_search 工具——检索文档切块，对齐 documents 路由的 503 门禁。"""
    from src.config import settings as app_settings  # noqa: PLC0415

    if not app_settings.document_library_enabled:
        raise HTTPException(status_code=503, detail="文档库功能未启用（DOCUMENTS__ENABLED=0）")

    store, *_rest = engines
    query = _require_query(arguments, "document_search")
    top_k = _bounded_int(arguments, "top_k", 5, 1, 50)
    threshold = _bounded_float(arguments, "threshold", 0.2)

    retriever = DocumentRetriever(DocumentStore(store), get_document_index())
    try:
        chunks = retriever.search(query=query, top_k=top_k, threshold=threshold)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"document_search 失败: {exc}") from exc

    return McpToolCallResponse(tool_name="document_search", count=len(chunks), result=list(chunks))
