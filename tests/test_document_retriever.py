"""DocumentRetriever 检索测试。"""

from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

import numpy as np

from src.memory.index import IndexManager
from src.memory.store import MemoryStore
from src.rag.document_retriever import DocumentRetriever
from src.rag.document_store import DocumentStore


def _setup(tmp_path: Path) -> tuple[DocumentStore, IndexManager]:
    """构造一个含两个切块的文档库（向量已知，无需加载 embedding 模型）。"""
    mem = MemoryStore.create(str(tmp_path / "test.db"))
    docs = DocumentStore(mem)
    idx = IndexManager(dimension=4)
    doc_id = docs.add_document("notes.txt")
    faiss_ids = idx.add(np.array([[1.0, 0.0, 0.0, 0.0], [0.0, 1.0, 0.0, 0.0]], dtype=np.float32))
    docs.add_chunk(doc_id, 0, "hello world", faiss_id=faiss_ids[0], token_count=2)
    docs.add_chunk(doc_id, 1, "goodbye moon", faiss_id=faiss_ids[1], token_count=2)
    return docs, idx


def test_search_returns_ranked_chunks(tmp_path: Path) -> None:
    """检索按相似度降序返回，最相关的切块排第一。"""
    docs, idx = _setup(tmp_path)
    retriever = DocumentRetriever(
        docs, idx, embed_fn=lambda q: np.array([1.0, 0.0, 0.0, 0.0], dtype=np.float32)
    )

    results = retriever.search("hello", top_k=2, threshold=0.0)

    assert len(results) == 2
    assert results[0]["content"] == "hello world"
    assert results[0]["document_name"] == "notes.txt"
    assert results[0]["similarity"] > 0.9
    assert results[1]["content"] == "goodbye moon"


def test_search_filters_by_threshold(tmp_path: Path) -> None:
    """相似度低于阈值的切块被过滤。"""
    docs, idx = _setup(tmp_path)
    retriever = DocumentRetriever(
        docs, idx, embed_fn=lambda q: np.array([1.0, 0.0, 0.0, 0.0], dtype=np.float32)
    )

    results = retriever.search("hello", top_k=2, threshold=0.5)

    assert len(results) == 1
    assert results[0]["content"] == "hello world"


def test_search_empty_when_no_match(tmp_path: Path) -> None:
    """查询与所有切块都不相似时返回空列表。"""
    docs, idx = _setup(tmp_path)
    retriever = DocumentRetriever(
        docs, idx, embed_fn=lambda q: np.array([0.0, 0.0, 1.0, 0.0], dtype=np.float32)
    )

    results = retriever.search("unrelated", top_k=2, threshold=0.5)

    assert results == []


def test_search_respects_top_k(tmp_path: Path) -> None:
    """top_k 限制返回数量——即使命中更多切块也只返回前 k 个。"""
    docs, idx = _setup(tmp_path)
    retriever = DocumentRetriever(
        docs, idx, embed_fn=lambda q: np.array([1.0, 0.0, 0.0, 0.0], dtype=np.float32)
    )

    results = retriever.search("hello", top_k=1, threshold=0.0)

    assert len(results) == 1
    assert results[0]["content"] == "hello world"


def test_search_defaults_embed_fn_to_module_embed(tmp_path: Path) -> None:
    """embed_fn 缺省时回退到模块级 embed（调用时解析，可被 patch）。"""
    docs, idx = _setup(tmp_path)
    retriever = DocumentRetriever(docs, idx)  # embed_fn=None → 模块级 embed

    with patch(
        "src.rag.document_retriever.embed",
        return_value=np.array([1.0, 0.0, 0.0, 0.0], dtype=np.float32),
    ) as mock_embed:
        results = retriever.search("hello", top_k=2, threshold=0.0)

    mock_embed.assert_called_once_with("hello")
    assert len(results) == 2


def test_search_empty_index_returns_empty(tmp_path: Path) -> None:
    """空文档库（索引无向量）检索不崩溃，返回空列表。"""
    mem = MemoryStore.create(str(tmp_path / "empty.db"))
    docs = DocumentStore(mem)
    idx = IndexManager(dimension=4)  # 未添加任何向量
    retriever = DocumentRetriever(
        docs, idx, embed_fn=lambda q: np.array([1.0, 0.0, 0.0, 0.0], dtype=np.float32)
    )

    assert retriever.search("anything", top_k=5, threshold=0.0) == []


def test_search_sorts_by_similarity_not_chunk_index(tmp_path: Path) -> None:
    """检索结果按相似度降序，而非 DB 的 chunk_index 顺序。

    Phase 1000 Batch 162：修复排序契约——高相似 chunk 的 chunk_index 更大时，
    旧实现按 `get_chunks_by_faiss_ids` 的 DB 顺序（document_id, chunk_index）返回，
    违反 docstring「按相似度降序」。原测试 `test_search_returns_ranked_chunks`
    因 chunk_index 0 恰好比 1 更相似而巧合通过，本测试用反向相似度对抗。
    """
    docs, idx = _setup(tmp_path)
    # 查询向量贴近 chunk 1（[0,1,0,0]），而非 chunk 0（[1,0,0,0]）
    retriever = DocumentRetriever(
        docs, idx, embed_fn=lambda q: np.array([0.0, 1.0, 0.0, 0.0], dtype=np.float32)
    )

    results = retriever.search("moon", top_k=2, threshold=0.0)

    assert len(results) == 2
    # 高相似 chunk（chunk_index=1）应排第一，而非按 chunk_index 升序
    assert results[0]["content"] == "goodbye moon"
    assert results[0]["similarity"] > results[1]["similarity"]
    assert results[1]["content"] == "hello world"
