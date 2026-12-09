"""DocumentIndexer 切块 + 入库测试。"""

from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

import numpy as np

from src.memory.index import IndexManager
from src.memory.store import MemoryStore
from src.rag.document_indexer import DocumentIndexer, chunk_text
from src.rag.document_store import DocumentStore


def test_chunk_text_empty() -> None:
    """空白文本返回空列表。"""
    assert chunk_text("") == []
    assert chunk_text("   ") == []


def test_chunk_text_splits_with_overlap() -> None:
    """重叠切块：块边界正确，相邻块共享 overlap 字符。"""
    text = "abcdefghij"  # 10 字符
    chunks = chunk_text(text, chunk_size=4, chunk_overlap=2)
    assert chunks == ["abcd", "cdef", "efgh", "ghij"]


def test_chunk_text_single_chunk() -> None:
    """文本短于 chunk_size 时返回单块。"""
    assert chunk_text("hello", chunk_size=10, chunk_overlap=2) == ["hello"]


def test_chunk_text_rejects_overlap_ge_size() -> None:
    """chunk_overlap >= chunk_size 抛 ValueError（切块循环不前进）。"""
    try:
        chunk_text("x" * 10, chunk_size=4, chunk_overlap=4)
        raise AssertionError("expected ValueError")
    except ValueError:
        pass


def test_index_document_single_chunk(tmp_path: Path) -> None:
    """单块入库：embed 一次、写 1 个 chunk、索引能搜回。"""
    mem = MemoryStore.create(str(tmp_path / "test.db"))
    docs = DocumentStore(mem)
    idx = IndexManager(dimension=4)
    indexer = DocumentIndexer(docs, idx)
    doc_id = docs.add_document("notes.txt")

    with patch(
        "src.rag.document_indexer.embed",
        return_value=np.array([[1.0, 0.0, 0.0, 0.0]], dtype=np.float32),
    ):
        n = indexer.index_document(doc_id, "short doc")

    assert n == 1
    chunks = docs.get_chunks(doc_id)
    assert len(chunks) == 1
    assert chunks[0]["faiss_id"] == 0
    doc = docs.get_document(doc_id)
    assert doc is not None
    assert doc["chunk_count"] == 1
    results = idx.search(np.array([1.0, 0.0, 0.0, 0.0], dtype=np.float32), k=1)
    assert results[0][0] == 0


def test_index_document_multiple_chunks_sequential_ids(tmp_path: Path) -> None:
    """多块入库：faiss_id 按块顺序自增，chunk_count 回写正确。"""
    mem = MemoryStore.create(str(tmp_path / "test.db"))
    docs = DocumentStore(mem)
    idx = IndexManager(dimension=4)
    indexer = DocumentIndexer(docs, idx)
    doc_id = docs.add_document("long.txt")

    def fake_embed(chunks: list[str]) -> np.ndarray:
        n = len(chunks)
        return np.eye(n, 4, dtype=np.float32)

    with patch("src.rag.document_indexer.embed", side_effect=fake_embed):
        n = indexer.index_document(doc_id, "a" * 550)

    assert n == 2
    chunks = docs.get_chunks(doc_id)
    assert [c["faiss_id"] for c in chunks] == [0, 1]
    assert [c["chunk_index"] for c in chunks] == [0, 1]
    doc = docs.get_document(doc_id)
    assert doc is not None
    assert doc["chunk_count"] == 2
