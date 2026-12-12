"""MCP 工具调用端点测试（Phase 71 后端 MCP 演示 server）。"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import ExitStack, contextmanager
from typing import Any
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from tests.helpers import build_mock_engines, make_client


@contextmanager
def _mcp_client(
    recall: Any | None = None,
    retriever: Any | None = None,
    *,
    document_enabled: bool = True,
) -> Iterator[TestClient]:
    """构造 MCP 端点测试 client——按需注入 mock recall/retriever。

    document_search 路径会真实构造 ``DocumentStore`` / ``get_document_index``，
    故一律 patch 掉以避免触碰真实文件系统与 usearch 索引。
    """
    engines = build_mock_engines(recall=recall)
    with ExitStack() as stack:
        client = stack.enter_context(
            make_client(engines=engines, document_library_enabled=document_enabled)
        )
        stack.enter_context(patch("api.routers.mcp.DocumentStore"))
        stack.enter_context(patch("api.routers.mcp.get_document_index"))
        if retriever is not None:
            stack.enter_context(patch("api.routers.mcp.DocumentRetriever", return_value=retriever))
        yield client


def test_list_tools_returns_two_tools() -> None:
    """GET /mcp/tools 返回 memory_search + document_search 两个工具条目。"""
    with _mcp_client() as client:
        resp = client.get("/mcp/tools")
        assert resp.status_code == 200
        tools = resp.json()
        assert [t["name"] for t in tools] == ["memory_search", "document_search"]
        for tool in tools:
            assert tool["description"]
            assert tool["inputSchema"]["type"] == "object"
            assert "query" in tool["inputSchema"]["required"]


def test_call_memory_search_routes_to_recall() -> None:
    """POST /mcp/call memory_search 路由到 recall.recall()。"""
    recall = MagicMock()
    recall.recall.return_value = [{"_row_type": "fact", "content": "用户喜欢咖啡", "id": 1}]

    with _mcp_client(recall=recall) as client:
        resp = client.post(
            "/mcp/call",
            json={"tool_name": "memory_search", "arguments": {"query": "咖啡", "top_k": 3}},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["tool_name"] == "memory_search"
        assert data["count"] == 1
        assert data["result"][0]["content"] == "用户喜欢咖啡"
        recall.recall.assert_called_once_with(query="咖啡", top_k=3, threshold=0.1, strengthen=True)


def test_call_document_search_routes_to_retriever() -> None:
    """POST /mcp/call document_search 路由到 DocumentRetriever.search()。"""
    fake_retriever = MagicMock()
    fake_retriever.search.return_value = [
        {
            "document_id": 1,
            "document_name": "a.txt",
            "chunk_index": 0,
            "content": "hello world",
            "similarity": 0.9,
            "token_count": 2,
        }
    ]

    with _mcp_client(retriever=fake_retriever) as client:
        resp = client.post(
            "/mcp/call",
            json={
                "tool_name": "document_search",
                "arguments": {"query": "hello", "top_k": 5, "threshold": 0.0},
            },
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["tool_name"] == "document_search"
        assert data["count"] == 1
        assert data["result"][0]["content"] == "hello world"
        fake_retriever.search.assert_called_once_with(query="hello", top_k=5, threshold=0.0)


def test_call_unknown_tool_returns_404() -> None:
    """POST /mcp/call 未知工具名返回 404。"""
    with _mcp_client() as client:
        resp = client.post("/mcp/call", json={"tool_name": "no_such_tool", "arguments": {}})
        assert resp.status_code == 404


def test_call_memory_search_missing_query_returns_422() -> None:
    """memory_search 缺少必填 query 参数返回 422。"""
    with _mcp_client() as client:
        resp = client.post(
            "/mcp/call", json={"tool_name": "memory_search", "arguments": {"top_k": 3}}
        )
        assert resp.status_code == 422


def test_call_document_search_disabled_returns_503() -> None:
    """文档库总开关关闭时 document_search 返回 503（对齐 documents 路由门禁）。"""
    with _mcp_client(document_enabled=False) as client:
        resp = client.post(
            "/mcp/call",
            json={"tool_name": "document_search", "arguments": {"query": "hello"}},
        )
        assert resp.status_code == 503


def test_memory_search_nan_threshold_falls_back_to_default() -> None:
    """threshold 为 "nan" 字符串时回退默认 0.1，而非静默放宽到 1.0。

    ``float("nan")`` 能成功解析，但 ``min(1.0, nan)`` 返回 1.0（最松阈值），
    等价于把阈值放宽到最松——安全缺陷（Phase 71 审查发现）。
    """
    recall = MagicMock()
    recall.recall.return_value = []

    with _mcp_client(recall=recall) as client:
        resp = client.post(
            "/mcp/call",
            json={
                "tool_name": "memory_search",
                "arguments": {"query": "q", "threshold": "nan"},
            },
        )
        assert resp.status_code == 200
        recall.recall.assert_called_once_with(query="q", top_k=5, threshold=0.1, strengthen=True)


def test_memory_search_strengthen_false_string_is_honored() -> None:
    """strengthen 传字符串 "false" 时解析为 False，而非 bool("false")==True 篡改。"""
    recall = MagicMock()
    recall.recall.return_value = []

    with _mcp_client(recall=recall) as client:
        resp = client.post(
            "/mcp/call",
            json={
                "tool_name": "memory_search",
                "arguments": {"query": "q", "strengthen": "false"},
            },
        )
        assert resp.status_code == 200
        recall.recall.assert_called_once_with(query="q", top_k=5, threshold=0.1, strengthen=False)


def test_memory_search_top_k_clamped_to_minimum() -> None:
    """top_k=0 被 _bounded_int 夹取到下限 1，而非透传非法 0。"""
    recall = MagicMock()
    recall.recall.return_value = []

    with _mcp_client(recall=recall) as client:
        resp = client.post(
            "/mcp/call",
            json={"tool_name": "memory_search", "arguments": {"query": "q", "top_k": 0}},
        )
        assert resp.status_code == 200
        recall.recall.assert_called_once_with(query="q", top_k=1, threshold=0.1, strengthen=True)


def test_memory_search_top_k_clamped_to_maximum() -> None:
    """top_k=999 被 _bounded_int 夹取到上限 50。"""
    recall = MagicMock()
    recall.recall.return_value = []

    with _mcp_client(recall=recall) as client:
        resp = client.post(
            "/mcp/call",
            json={"tool_name": "memory_search", "arguments": {"query": "q", "top_k": 999}},
        )
        assert resp.status_code == 200
        recall.recall.assert_called_once_with(query="q", top_k=50, threshold=0.1, strengthen=True)


def test_memory_search_top_k_invalid_falls_back_to_default() -> None:
    """top_k 为不可解析字符串时回退默认 5（非法值不污染召回参数）。"""
    recall = MagicMock()
    recall.recall.return_value = []

    with _mcp_client(recall=recall) as client:
        resp = client.post(
            "/mcp/call",
            json={"tool_name": "memory_search", "arguments": {"query": "q", "top_k": "abc"}},
        )
        assert resp.status_code == 200
        recall.recall.assert_called_once_with(query="q", top_k=5, threshold=0.1, strengthen=True)
