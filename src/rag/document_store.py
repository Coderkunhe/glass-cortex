"""外部文档库存储——documents + document_chunks 两表的 CRUD 层。

复用 MemoryStore 的同一 SQLite 连接（schema v13 迁移建表），享受一致的
lifecycle / profile 切换 / close。文档语义与 episode/fact 完全不同：无时间
衰减、无置信度，按 document_id 归属、按文档级联删 chunk。
"""

from __future__ import annotations

import sqlite3
from typing import TypedDict

from src.memory.store import MemoryStore


class DocumentRow(TypedDict, total=False):
    """documents 表行——一个用户上传的文档元数据。"""

    id: int
    filename: str
    content_type: str
    chunk_count: int
    created_at: float


class DocumentChunkRow(TypedDict, total=False):
    """document_chunks 表行——一个文档切块。"""

    id: int
    document_id: int
    chunk_index: int
    content: str
    faiss_id: int | None
    token_count: int


class DocumentStore:
    """外部文档库 CRUD 层。

    与 MemoryStore 共享同一 SQLite 连接（schema v13 建表），文档/切块语义
    独立于 episode/fact：无时间衰减、无置信度，按文档级联删除。
    """

    def __init__(self, store: MemoryStore) -> None:
        self._store = store

    @property
    def _conn(self) -> sqlite3.Connection:
        conn = self._store.conn
        if conn is None:
            raise RuntimeError("数据库未初始化——请先调用 MemoryStore.init_db()")
        return conn

    # ── documents ──────────────────────────────────────────────

    def add_document(self, filename: str, content_type: str = "text/plain") -> int:
        """插入一个文档，返回 document_id。"""
        cursor = self._conn.execute(
            "INSERT INTO documents (filename, content_type) VALUES (?, ?)",
            (filename, content_type),
        )
        self._conn.commit()
        rowid = cursor.lastrowid
        assert rowid is not None
        return rowid

    def list_documents(self) -> list[DocumentRow]:
        """列出全部文档，按创建时间倒序。"""
        rows = self._conn.execute("SELECT * FROM documents ORDER BY created_at DESC").fetchall()
        return [dict(row) for row in rows]  # type: ignore[misc]  # sqlite3.Row→dict loses column type

    def get_document(self, document_id: int) -> DocumentRow | None:
        """按 id 取单个文档，不存在返回 None。"""
        row = self._conn.execute("SELECT * FROM documents WHERE id = ?", (document_id,)).fetchone()
        return dict(row) if row else None  # type: ignore[return-value]  # sqlite3.Row→dict loses column type

    # ── chunks ─────────────────────────────────────────────────

    def add_chunk(
        self,
        document_id: int,
        chunk_index: int,
        content: str,
        faiss_id: int,
        token_count: int,
    ) -> int:
        """插入一个切块，返回 chunk 行 id。"""
        cursor = self._conn.execute(
            "INSERT INTO document_chunks "
            "(document_id, chunk_index, content, faiss_id, token_count) "
            "VALUES (?, ?, ?, ?, ?)",
            (document_id, chunk_index, content, faiss_id, token_count),
        )
        self._conn.commit()
        rowid = cursor.lastrowid
        assert rowid is not None
        return rowid

    def get_chunks(self, document_id: int) -> list[DocumentChunkRow]:
        """按文档 id 取全部切块，按 chunk_index 升序。"""
        rows = self._conn.execute(
            "SELECT * FROM document_chunks WHERE document_id = ? ORDER BY chunk_index",
            (document_id,),
        ).fetchall()
        return [dict(row) for row in rows]  # type: ignore[misc]  # sqlite3.Row→dict loses column type

    def get_chunks_by_faiss_ids(self, faiss_ids: list[int]) -> list[DocumentChunkRow]:
        """按 faiss_id 批量取切块（检索命中后回填内容用）。"""
        if not faiss_ids:
            return []
        placeholders = ",".join("?" * len(faiss_ids))
        rows = self._conn.execute(
            f"SELECT * FROM document_chunks WHERE faiss_id IN ({placeholders}) "
            f"ORDER BY document_id, chunk_index",
            faiss_ids,
        ).fetchall()
        return [dict(row) for row in rows]  # type: ignore[misc]  # sqlite3.Row→dict loses column type

    def set_chunk_count(self, document_id: int, chunk_count: int) -> None:
        """回写文档的切块数（入库完成后更新元数据）。"""
        self._conn.execute(
            "UPDATE documents SET chunk_count = ? WHERE id = ?",
            (chunk_count, document_id),
        )
        self._conn.commit()

    # ── delete ─────────────────────────────────────────────────

    def delete_document(self, document_id: int) -> list[int]:
        """删除文档（级联删 chunk），返回被删 chunk 的 faiss_id 列表。

        调用方需用返回的 faiss_id 清理向量索引——SQLite 级联删不会动 usearch。
        """
        chunks = self.get_chunks(document_id)
        self._conn.execute("DELETE FROM documents WHERE id = ?", (document_id,))
        self._conn.commit()
        return [c["faiss_id"] for c in chunks if c["faiss_id"] is not None]
