"""API 访客不持久化测试 — 认证启用时，无/错误 key 的 /chat 只返回回复、不落库。

Phase 73 Batch 3：访客（无有效 ``X-API-Key``）的 ``/chat`` 跳过事实抽取 + 情节落库，
防污染共享画像 ``data/default/memory.db``。与 Batch 1/2 相同的 fail-open 语义——
``GLASSCORTEX_API_KEY`` 未设置时无访客概念，本地开发与现有测试全量持久化。
"""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from src.bootstrap import EngineBundle

from .helpers import _mock_api_trace, _mock_context_meta, build_mock_engines, make_client

_SECRET = "test-secret-guest"


def _guest_chat_engines() -> tuple[EngineBundle, MagicMock, MagicMock]:
    """构造返回 200 的 /chat 引擎 mock，同时 stub generate 与 generate_and_store。

    Returns:
        (engines, chat_engine, planner)——planner 需在
        ``patch("src.planner.IntentResult")`` 上下文内设置 classify_intent 返回值。
    """
    recall = MagicMock()
    recall.recall.return_value = []
    chat_engine = MagicMock()
    chat_engine.generate.return_value = ("Hi", _mock_context_meta(), _mock_api_trace())
    chat_engine.generate_and_store.return_value = (
        "Hi",
        1,
        _mock_context_meta(),
        _mock_api_trace(),
    )
    planner = MagicMock()
    engines = build_mock_engines(recall=recall, chat=chat_engine, planner=planner)
    return engines, chat_engine, planner


def test_guest_no_key_skips_persistence(monkeypatch: pytest.MonkeyPatch) -> None:
    """认证启用 + 无 key → 纯生成 generate()，不调 generate_and_store()，episode_id=-1。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    engines, chat_engine, planner = _guest_chat_engines()
    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines) as client:
            resp = client.post("/chat", json={"user_input": "hi"})
            assert resp.status_code == 200
            assert resp.json()["episode_id"] == -1
            chat_engine.generate.assert_called_once()
            chat_engine.generate_and_store.assert_not_called()


def test_guest_wrong_key_skips_persistence(monkeypatch: pytest.MonkeyPatch) -> None:
    """认证启用 + 错误 key → 仍判访客，跳过持久化。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    engines, chat_engine, planner = _guest_chat_engines()
    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines) as client:
            resp = client.post(
                "/chat",
                json={"user_input": "hi"},
                headers={"X-API-Key": "wrong-key"},
            )
            assert resp.status_code == 200
            chat_engine.generate.assert_called_once()
            chat_engine.generate_and_store.assert_not_called()


def test_authenticated_key_persists(monkeypatch: pytest.MonkeyPatch) -> None:
    """认证启用 + 正确 key → 正常持久化 generate_and_store()。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    engines, chat_engine, planner = _guest_chat_engines()
    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines) as client:
            resp = client.post(
                "/chat",
                json={"user_input": "hi"},
                headers={"X-API-Key": _SECRET},
            )
            assert resp.status_code == 200
            assert resp.json()["episode_id"] == 1
            chat_engine.generate_and_store.assert_called_once()
            chat_engine.generate.assert_not_called()


def test_fail_open_persists(monkeypatch: pytest.MonkeyPatch) -> None:
    """未设 GLASSCORTEX_API_KEY → 无访客概念，全量持久化（fail-open）。"""
    monkeypatch.delenv("GLASSCORTEX_API_KEY", raising=False)
    engines, chat_engine, planner = _guest_chat_engines()
    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines) as client:
            resp = client.post("/chat", json={"user_input": "hi"})
            assert resp.status_code == 200
            chat_engine.generate_and_store.assert_called_once()
            chat_engine.generate.assert_not_called()


def test_guest_stream_skips_store_response(monkeypatch: pytest.MonkeyPatch) -> None:
    """认证启用 + 无 key + stream → 不调 store_response()，done 事件 episode_id=-1。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    recall = MagicMock()
    recall.recall.return_value = []
    chat_engine = MagicMock()
    chat_engine.generate_stream.return_value = iter(
        [
            {"type": "token", "delta": "A"},
            {
                "type": "done",
                "response_text": "A",
                "context_meta": {},
                "api_trace": {},
                "episode_id": 1,
            },
        ]
    )
    planner = MagicMock()
    engines = build_mock_engines(recall=recall, chat=chat_engine, planner=planner)
    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines, response_cache_enabled=False) as client:
            resp = client.post("/chat", json={"user_input": "hi", "stream": True})
            assert resp.status_code == 200
            body = resp.text
            assert "event: done" in body
            chat_engine.store_response.assert_not_called()


def test_guest_empty_key_header_skips_persistence(monkeypatch: pytest.MonkeyPatch) -> None:
    """认证启用 + 空 X-API-Key header → 仍判访客（compare_digest("", secret) 失败）。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    engines, chat_engine, planner = _guest_chat_engines()
    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines) as client:
            resp = client.post(
                "/chat",
                json={"user_input": "hi"},
                headers={"X-API-Key": ""},
            )
            assert resp.status_code == 200
            chat_engine.generate.assert_called_once()
            chat_engine.generate_and_store.assert_not_called()


def test_guest_skips_plan_persistence(monkeypatch: pytest.MonkeyPatch) -> None:
    """认证启用 + 无 key → plan 落库门（not guest）跳过 store.insert_plan。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    recall = MagicMock()
    recall.recall.return_value = []
    store = MagicMock()
    store.insert_plan.return_value = 1
    chat_engine = MagicMock()
    chat_engine.generate.return_value = ("Hi", _mock_context_meta(), _mock_api_trace())
    planner = MagicMock()
    engines = build_mock_engines(store=store, recall=recall, chat=chat_engine, planner=planner)

    plan_result = MagicMock()
    plan_result.subtasks = [{"title": "t1"}]
    plan_result.dag_edges = []
    plan_result.rationale = "r"
    plan_result.confidence = 0.8
    planner.generate_plan.return_value = (plan_result, {})

    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines, plan_storage_enabled=True) as client:
            resp = client.post("/chat", json={"user_input": "hi"})
            assert resp.status_code == 200
            store.insert_plan.assert_not_called()


def test_authenticated_plan_persists(monkeypatch: pytest.MonkeyPatch) -> None:
    """认证启用 + 正确 key → plan 落库正常（store.insert_plan 被调用）。"""
    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    recall = MagicMock()
    recall.recall.return_value = []
    store = MagicMock()
    store.insert_plan.return_value = 1
    chat_engine = MagicMock()
    chat_engine.generate_and_store.return_value = (
        "Hi",
        1,
        _mock_context_meta(),
        _mock_api_trace(),
    )
    planner = MagicMock()
    engines = build_mock_engines(store=store, recall=recall, chat=chat_engine, planner=planner)

    plan_result = MagicMock()
    plan_result.subtasks = [{"title": "t1"}]
    plan_result.dag_edges = []
    plan_result.rationale = "r"
    plan_result.confidence = 0.8
    planner.generate_plan.return_value = (plan_result, {})

    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines, plan_storage_enabled=True) as client:
            resp = client.post(
                "/chat",
                json={"user_input": "hi"},
                headers={"X-API-Key": _SECRET},
            )
            assert resp.status_code == 200
            store.insert_plan.assert_called_once()


def test_guest_stream_done_episode_id_is_negative(monkeypatch: pytest.MonkeyPatch) -> None:
    """认证启用 + 无 key + stream → done 事件 episode_id=-1（本地 eid 跳过落库）。"""
    import json

    monkeypatch.setenv("GLASSCORTEX_API_KEY", _SECRET)
    recall = MagicMock()
    recall.recall.return_value = []
    chat_engine = MagicMock()
    chat_engine.generate_stream.return_value = iter(
        [
            {"type": "token", "delta": "A"},
            {
                "type": "done",
                "response_text": "A",
                "context_meta": {},
                "api_trace": {},
                "episode_id": 1,
            },
        ]
    )
    planner = MagicMock()
    engines = build_mock_engines(recall=recall, chat=chat_engine, planner=planner)
    with patch("src.planner.IntentResult") as mock_ir:
        mock_ir.return_value = MagicMock(category="闲聊", confidence=0.5, rationale="c")
        planner.classify_intent.return_value = (mock_ir.return_value, {})
        with make_client(engines, response_cache_enabled=False) as client:
            resp = client.post("/chat", json={"user_input": "hi", "stream": True})
            assert resp.status_code == 200
            body = resp.text
            done_data: dict[str, object] | None = None
            for block in body.strip().split("\n\n"):
                if "event: done" not in block:
                    continue
                for line in block.split("\n"):
                    if line.startswith("data: "):
                        done_data = json.loads(line[len("data: ") :])
            assert done_data is not None
            assert done_data["episode_id"] == -1
            chat_engine.store_response.assert_not_called()
