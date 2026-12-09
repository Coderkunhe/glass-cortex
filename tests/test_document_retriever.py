"""DocumentRetriever 检索测试。"""

from __future__ import annotations

from pathlib import Path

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
