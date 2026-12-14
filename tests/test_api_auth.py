"""API 认证测试 — X-API-Key 保护管理/写端点，/health 与体验层豁免。

Phase 73 Batch 1：``api/dependencies.py`` 新增 ``require_api_key`` 依赖，
fail-open 语义（``GLASSCORTEX_API_KEY`` 未设置 → 认证禁用，本地开发无感）。
"""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from .helpers import build_mock_engines, make_client

_SECRET = "test-secret-phase73"

# (HTTP method, path, request kwargs) — 管理/写层受保护端点（11 处）。
# 每个请求体均合法，确保唯一可能拒绝的就是认证依赖本身。
_PROTECTED_ENDPOINTS: list[tuple[str, str, dict[str, object]]] = [
    ("post", "/memory/decay", {"json": {}}),
    ("post", "/memory/facts/1/confidence", {"json": {"delta": 0.2, "reason": "user_star"}}),
    ("post", "/session/forget", {"json": {"session_id": "s1"}}),
    ("post", "/session/reset", {}),
    ("post", "/profiles/switch", {"json": {"name": "other"}}),
    ("post", "/profiles/newprof", {}),
    ("delete", "/profiles/newprof", {}),
    ("post", "/traces/delete-old", {"json": {"retention_limit": 10}}),
    ("post", "/documents/upload", {"files": {"file": ("a.txt", b"hello", "text/plain")}}),
    ("delete", "/documents/1", {}),
    ("get", "/admin/docs", {}),
]


@pytest.mark.parametrize(("method", "path", "kwargs"), _PROTECTED_ENDPOINTS)
def test_protected_endpoint_requires_key(
    monkeypatch: pytest.MonkeyPatch,
    method: str,
    path: str,
    kwargs: dict[str, object],
) -> None:
    """设置 key 后，受保护端点无 X-API-Key → 401。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    with make_client() as client:
        resp = getattr(client, method)(path, **kwargs)
    assert resp.status_code == 401


@pytest.mark.parametrize(("method", "path", "kwargs"), _PROTECTED_ENDPOINTS)
def test_protected_endpoint_rejects_wrong_key(
    monkeypatch: pytest.MonkeyPatch,
    method: str,
    path: str,
    kwargs: dict[str, object],
) -> None:
    """设置 key 后，受保护端点带错误 X-API-Key → 401。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    with make_client() as client:
        resp = getattr(client, method)(path, headers={"X-API-Key": "wrong-key"}, **kwargs)
    assert resp.status_code == 401


def test_memory_decay_with_correct_key(monkeypatch: pytest.MonkeyPatch) -> None:
    """正确 key → 受保护端点正常放行（200）。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    forget = MagicMock()
    forget.decay_all.return_value = []
    engines = build_mock_engines(forget=forget)
    with make_client(engines) as client:
        resp = client.post("/memory/decay", json={}, headers={"X-API-Key": _SECRET})
    assert resp.status_code == 200


def test_admin_docs_with_correct_key(monkeypatch: pytest.MonkeyPatch) -> None:
    """正确 key → admin 端点正常放行（200）。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    with make_client() as client:
        resp = client.get("/admin/docs", headers={"X-API-Key": _SECRET})
    assert resp.status_code == 200


# ── 豁免端点：设置 key 后仍无需认证 ─────────────────────────────


def test_health_exempt(monkeypatch: pytest.MonkeyPatch) -> None:
    """/health 豁免——设置 key 后无 key 仍 200。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    with make_client() as client:
        with patch("src.health.check_health") as mock_ch:
            mock_ch.return_value = {
                "database": {"status": "ok", "latency_ms": 1.0, "detail": "connected"},
                "faiss_index": {"status": "ok", "latency_ms": 0.0, "detail": "loaded"},
                "llm_api": {"status": "ok", "latency_ms": 0.0, "detail": "set"},
                "disk_space": {"status": "ok", "latency_ms": 0.0, "detail": "ok"},
                "embedding_model": {"status": "ok", "latency_ms": 0.0, "detail": "ok"},
            }
            resp = client.get("/health")
    assert resp.status_code == 200


def test_public_read_exempt(monkeypatch: pytest.MonkeyPatch) -> None:
    """体验层只读端点豁免——设置 key 后无 key 仍 200。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    store = MagicMock()
    store.get_all_episodes.return_value = []
    engines = build_mock_engines(store=store)
    with make_client(engines) as client:
        resp = client.get("/memory/episodes")
    assert resp.status_code == 200


def test_public_recall_exempt(monkeypatch: pytest.MonkeyPatch) -> None:
    """体验层交互端点豁免——/memory/recall 设置 key 后无 key 仍 200。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    recall = MagicMock()
    recall.recall.return_value = []
    engines = build_mock_engines(recall=recall)
    with make_client(engines) as client:
        resp = client.post("/memory/recall", json={"query": "hi"})
    assert resp.status_code == 200


# ── fail-open：未设置 key → 认证禁用 ─────────────────────────────


def test_fail_open_when_key_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    """未设置 GLASSCORTEX_API_KEY → 受保护端点也无需认证（200）。"""
    monkeypatch.delenv("GLASSCORTEX_API_KEY", raising=False)
    forget = MagicMock()
    forget.decay_all.return_value = []
    engines = build_mock_engines(forget=forget)
    with make_client(engines) as client:
        resp = client.post("/memory/decay", json={})
    assert resp.status_code == 200
