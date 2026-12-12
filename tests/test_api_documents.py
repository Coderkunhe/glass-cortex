"""documents API 端点测试（RAG 外部文档库）。"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import ExitStack, contextmanager
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock, patch

import numpy as np
from fastapi.testclient import TestClient

from src.bootstrap import EngineBundle
from src.memory.index import IndexManager
from src.memory.store import MemoryStore
from tests.helpers import make_client


def _engines(tmp_path: Path) -> EngineBundle:
    """构造一个真实 MemoryStore 的 EngineBundle（其余引擎 mock）。"""
    store = MemoryStore.create(str(tmp_path / "test.db"))
    return EngineBundle(
        store, MagicMock(), MagicMock(), MagicMock(), MagicMock(), MagicMock(), MagicMock()
    )


@contextmanager
def _doc_client(
    tmp_path: Path, chat: Any | None = None, *, enabled: bool = True
) -> Iterator[TestClient]:
    """构造文档端点测试 client，mock 独立索引 + 索引器/检索器 embed。

    ``enabled`` 控制 ``document_library_enabled`` 总开关——默认 True 让现有
    正路径测试通过；关闭时用于验证五端点 503 拒绝。
    """
    base = _engines(tmp_path)
    engines = (
        EngineBundle(base[0], base[1], base[2], base[3], chat, base[5], base[6])
        if chat is not None
        else base
    )
    doc_index = IndexManager(dimension=4)
    with ExitStack() as stack:
        client = stack.enter_context(make_client(engines=engines, document_library_enabled=enabled))
        stack.enter_context(
            patch("api.routers.documents.get_document_index", return_value=doc_index)
        )
        stack.enter_context(patch("api.routers.documents.save_document_index"))
        stack.enter_context(
            patch(
                "src.rag.document_indexer.embed",
                return_value=np.array([[1.0, 0.0, 0.0, 0.0]], dtype=np.float32),
            )
        )
        stack.enter_context(
            patch(
                "src.rag.document_retriever.embed",
                return_value=np.array([1.0, 0.0, 0.0, 0.0], dtype=np.float32),
            )
        )
        yield client


def test_upload_list_delete_roundtrip(tmp_path: Path) -> None:
    """上传 → 列表 → 删除全链路。"""
    with _doc_client(tmp_path) as client:
        resp = client.post(
            "/documents/upload", files={"file": ("a.txt", "hello world", "text/plain")}
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["filename"] == "a.txt"
        assert data["chunk_count"] == 1

        listed = client.get("/documents").json()
        assert len(listed) == 1
        assert listed[0]["filename"] == "a.txt"

        del_resp = client.delete(f"/documents/{data['document_id']}")
        assert del_resp.status_code == 200
        assert client.get("/documents").json() == []


def test_upload_rejects_non_utf8(tmp_path: Path) -> None:
    """非 UTF-8 文件返回 400。"""
    with _doc_client(tmp_path) as client:
        resp = client.post(
            "/documents/upload", files={"file": ("bad.txt", b"\xff\xfe\x00", "text/plain")}
        )
        assert resp.status_code == 400


def test_upload_rejects_unsupported_extension(tmp_path: Path) -> None:
    """非文本扩展名（如 .exe）在上传读入内存前即被拒绝，返回 400。"""
    with _doc_client(tmp_path) as client:
        resp = client.post(
            "/documents/upload",
            files={"file": ("malware.exe", b"MZ\x90\x00", "application/octet-stream")},
        )
        assert resp.status_code == 400


def test_upload_rejects_oversized_document(tmp_path: Path) -> None:
    """超过大小上限的文档返回 413，避免全量读入内存的 DoS。

    DocumentConfig 为 frozen dataclass，无法 ``setattr`` 字段，故 patch 掉
    documents 模块级的 ``settings`` 引用，注入一个上限 100 字节的假配置。
    """
    fake_settings = MagicMock()
    fake_settings.documents.max_upload_bytes = 100
    fake_settings.documents.allowed_extensions = (".txt",)
    with _doc_client(tmp_path) as client:
        with patch("api.routers.documents.settings", fake_settings):
            resp = client.post(
                "/documents/upload",
                files={"file": ("big.txt", b"x" * 1000, "text/plain")},
            )
        assert resp.status_code == 413


def test_disabled_endpoints_refuse_with_503(tmp_path: Path) -> None:
    """文档库总开关关闭时，五个端点一律返回 503（功能未启用）。

    用 503 而非 404——ask 端点的 404 已表示「无匹配片段」，二者语义不可混淆。
    """
    with _doc_client(tmp_path, enabled=False) as client:
        assert client.get("/documents").status_code == 503
        assert (
            client.post(
                "/documents/upload",
                files={"file": ("a.txt", "hello world", "text/plain")},
            ).status_code
            == 503
        )
        assert client.post("/documents/search", json={"query": "hello"}).status_code == 503
        assert client.post("/documents/ask", json={"query": "hello"}).status_code == 503
        assert client.delete("/documents/1").status_code == 503


def test_status_reports_enabled_flag(tmp_path: Path) -> None:
    """状态端点始终 200 返回开关状态——不受五端点 503 门禁影响（前端据此渲染禁用态）。"""
    with _doc_client(tmp_path) as client:
        assert client.get("/documents/status").json() == {"enabled": True}
    with _doc_client(tmp_path, enabled=False) as client:
        assert client.get("/documents/status").json() == {"enabled": False}


def test_delete_missing_returns_404(tmp_path: Path) -> None:
    """删除不存在的文档返回 404。"""
    with _doc_client(tmp_path) as client:
        assert client.delete("/documents/999").status_code == 404


def test_search_returns_seeded_chunk(tmp_path: Path) -> None:
    """上传后检索能命中刚入库的切块。"""
    with _doc_client(tmp_path) as client:
        client.post("/documents/upload", files={"file": ("a.txt", "hello world", "text/plain")})
        resp = client.post(
            "/documents/search", json={"query": "hello", "top_k": 5, "threshold": 0.0}
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["count"] == 1
        assert data["chunks"][0]["content"] == "hello world"


def test_ask_generates_cited_answer(tmp_path: Path) -> None:
    """问答端点检索 + 调用 LLM，返回带引用的回答。"""
    fake_response = MagicMock()
    fake_response.choices = [MagicMock(message=MagicMock(content="答案是 X [a.txt#0]"))]
    chat = MagicMock()
    chat.client.chat.completions.create.return_value = fake_response

    with _doc_client(tmp_path, chat=chat) as client:
        client.post("/documents/upload", files={"file": ("a.txt", "hello world", "text/plain")})
        resp = client.post("/documents/ask", json={"query": "hello", "top_k": 3})
        assert resp.status_code == 200
        data = resp.json()
        assert data["answer"] == "答案是 X [a.txt#0]"
        assert data["chunks"][0]["content"] == "hello world"


def test_ask_system_prompt_instructs_plain_text(tmp_path: Path) -> None:
    """问答端点的 system prompt 要求纯文本输出（前端纯文本渲染，避免 Markdown 星号泄漏）。"""
    fake_response = MagicMock()
    fake_response.choices = [MagicMock(message=MagicMock(content="答案 [a.txt#0]"))]
    chat = MagicMock()
    chat.client.chat.completions.create.return_value = fake_response

    with _doc_client(tmp_path, chat=chat) as client:
        client.post("/documents/upload", files={"file": ("a.txt", "hello world", "text/plain")})
        client.post("/documents/ask", json={"query": "hello", "top_k": 3})

        create = chat.client.chat.completions.create
        system_prompt = create.call_args.kwargs["messages"][0]["content"]
        assert "纯文本" in system_prompt
        assert "不要使用 Markdown" in system_prompt
