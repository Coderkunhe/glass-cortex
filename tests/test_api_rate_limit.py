"""API 限流测试 — 体验层 LLM 交互端点按 IP 滑动窗口限流（Phase 73 Batch 2）。

覆盖：超限 429 / 限内放行 / fail-open / 按 IP 独立计数 / 三端点（chat/ask/classify）。
"""

from __future__ import annotations

from collections.abc import Iterator
from unittest.mock import MagicMock, patch

import pytest

from api.rate_limit import _reset_rate_limiter
from src.bootstrap import EngineBundle

from .helpers import _mock_api_trace, _mock_context_meta, build_mock_engines, make_client


@pytest.fixture(autouse=True)
def _clean_rate_limiter() -> Iterator[None]:
    """每个测试前后清空限流状态，避免跨测试泄漏。"""
    _reset_rate_limiter()
    yield
    _reset_rate_limiter()


def _chat_200_engines() -> tuple[EngineBundle, MagicMock]:
    """构造返回 200 的 /chat 引擎 mock（复用 test_api_chat 的 mock 模式）。

    Returns:
        (engines, planner)——planner 需在 ``patch("src.planner.IntentResult")``
        上下文内设置 ``classify_intent`` 返回值。
    """
    recall = MagicMock()
    recall.recall.return_value = [{"id": 1, "content": "ctx", "composite_score": 0.9}]
    chat_engine = MagicMock()
    chat_engine.generate_and_store.return_value = (
        "Hi",
        1,
        _mock_context_meta(),
        _mock_api_trace(),
    )
    planner = MagicMock()
    engines = build_mock_engines(recall=recall, chat=chat_engine, planner=planner)
    return engines, planner


def test_chat_over_limit_returns_429(monkeypatch: pytest.MonkeyPatch) -> None:
    """限流内放行、超限返回 429。"""
    monkeypatch.setenv("RATE_LIMIT_RPM", "3")
    engines, planner = _chat_200_engines()
    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines) as client:
            for _ in range(3):
                assert client.post("/chat", json={"user_input": "hi"}).status_code == 200
            resp = client.post("/chat", json={"user_input": "hi"})
            assert resp.status_code == 429
            assert "detail" in resp.json()


def test_chat_fail_open_when_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    """未设置 RATE_LIMIT_RPM → 不限流（fail-open）。"""
    monkeypatch.delenv("RATE_LIMIT_RPM", raising=False)
    engines, planner = _chat_200_engines()
    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines) as client:
            for _ in range(5):
                assert client.post("/chat", json={"user_input": "hi"}).status_code == 200


def test_rate_limit_independent_per_ip(monkeypatch: pytest.MonkeyPatch) -> None:
    """不同 IP 独立计数，互不影响。"""
    monkeypatch.setenv("RATE_LIMIT_RPM", "2")
    engines, planner = _chat_200_engines()
    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines) as client:
            ip_a = {"X-Forwarded-For": "1.1.1.1"}
            ip_b = {"X-Forwarded-For": "2.2.2.2"}
            assert client.post("/chat", json={"user_input": "hi"}, headers=ip_a).status_code == 200
            assert client.post("/chat", json={"user_input": "hi"}, headers=ip_a).status_code == 200
            assert client.post("/chat", json={"user_input": "hi"}, headers=ip_a).status_code == 429
            # IP B 不受 IP A 超限影响
            assert client.post("/chat", json={"user_input": "hi"}, headers=ip_b).status_code == 200


def test_documents_ask_over_limit_returns_429(monkeypatch: pytest.MonkeyPatch) -> None:
    """/documents/ask 超限返回 429（限流先于文档库开关检查）。"""
    monkeypatch.setenv("RATE_LIMIT_RPM", "2")
    with make_client() as client:
        client.post("/documents/ask", json={"query": "hi"})
        client.post("/documents/ask", json={"query": "hi"})
        resp = client.post("/documents/ask", json={"query": "hi"})
        assert resp.status_code == 429


def test_planner_classify_over_limit_returns_429(monkeypatch: pytest.MonkeyPatch) -> None:
    """/planner/classify 超限返回 429。"""
    monkeypatch.setenv("RATE_LIMIT_RPM", "2")
    with make_client() as client:
        client.post("/planner/classify", json={"user_msg": "hi"})
        client.post("/planner/classify", json={"user_msg": "hi"})
        resp = client.post("/planner/classify", json={"user_msg": "hi"})
        assert resp.status_code == 429
