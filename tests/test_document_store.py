"""DocumentStore CRUD + v13 迁移测试。"""

from __future__ import annotations

from pathlib import Path

from src.memory.store import MemoryStore
from src.rag.document_store import DocumentStore


def _make(tmp_path: Path) -> tuple[MemoryStore, DocumentStore]:
    """构造一个已初始化的 MemoryStore + 其上的 DocumentStore。"""
    mem = MemoryStore.create(str(tmp_path / "test.db"))
    docs = DocumentStore(mem)
    return mem, docs


def test_v13_migration_creates_document_tables(tmp_path: Path) -> None:
    """新库 init 后应有 documents + document_chunks 表，且版本 ≥ 13。"""
    mem = MemoryStore.create(str(tmp_path / "test.db"))
    conn = mem.conn
    assert conn is not None
    tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert "documents" in tables
    assert "document_chunks" in tables
    version = conn.execute("SELECT MAX(version) FROM schema_version").fetchone()[0]
    assert version >= 13


def test_add_and_list_document(tmp_path: Path) -> None:
    """add_document 返回 id，list_documents 能查到。"""
    _, docs = _make(tmp_path)
    doc_id = docs.add_document("notes.txt")
    listed = docs.list_documents()
    assert len(listed) == 1
    assert listed[0]["id"] == doc_id
    assert listed[0]["filename"] == "notes.txt"
    assert listed[0]["content_type"] == "text/plain"


def test_add_and_get_chunks(tmp_path: Path) -> None:
    """add_chunk 后 get_chunks 按 chunk_index 升序返回。"""
    _, docs = _make(tmp_path)
    doc_id = docs.add_document("a.txt")
    docs.add_chunk(doc_id, 0, "chunk0", faiss_id=10, token_count=2)
    docs.add_chunk(doc_id, 1, "chunk1", faiss_id=11, token_count=2)
    chunks = docs.get_chunks(doc_id)
    assert len(chunks) == 2
    assert [c["chunk_index"] for c in chunks] == [0, 1]
    assert chunks[1]["faiss_id"] == 11


def test_get_chunks_by_faiss_ids_orders_by_chunk_index(tmp_path: Path) -> None:
    """批量按 faiss_id 取切块，返回按 chunk_index 排序，与输入顺序无关。"""
    _, docs = _make(tmp_path)
    doc_id = docs.add_document("a.txt")
    docs.add_chunk(doc_id, 0, "c0", faiss_id=100, token_count=1)
    docs.add_chunk(doc_id, 1, "c1", faiss_id=101, token_count=1)
    docs.add_chunk(doc_id, 2, "c2", faiss_id=102, token_count=1)
    chunks = docs.get_chunks_by_faiss_ids([102, 100])
    assert [c["faiss_id"] for c in chunks] == [100, 102]


def test_set_chunk_count(tmp_path: Path) -> None:
    """set_chunk_count 回写文档元数据。"""
    _, docs = _make(tmp_path)
    doc_id = docs.add_document("a.txt")
    docs.set_chunk_count(doc_id, 5)
    doc = docs.get_document(doc_id)
    assert doc is not None
    assert doc["chunk_count"] == 5


def test_delete_document_cascades_chunks_and_returns_faiss_ids(tmp_path: Path) -> None:
    """删文档级联删 chunk，并返回被删 chunk 的 faiss_id 列表。"""
    _, docs = _make(tmp_path)
    doc_id = docs.add_document("a.txt")
    docs.add_chunk(doc_id, 0, "c0", faiss_id=200, token_count=1)
    faiss_ids = docs.delete_document(doc_id)
    assert faiss_ids == [200]
    assert docs.get_document(doc_id) is None
    assert docs.get_chunks(doc_id) == []
