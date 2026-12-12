"""文档检索——embed 查询 → 搜文档索引 → 回填切块内容。

与 RecallEngine 不同：文档检索无强度衰减/置信度/MMR 的 episode/fact 语义，
只按相似度排序返回切块，包装成统一字典供 API 层序列化。
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np

from src.embed import embed
from src.memory.index import IndexManager
from src.rag.document_store import DocumentStore


class DocumentRetriever:
    """文档语义检索器——查询 → top-k 切块。"""

    def __init__(
        self,
        store: DocumentStore,
        index: IndexManager,
        embed_fn: Callable[[str], np.ndarray] | None = None,
    ) -> None:
        self._store = store
        self._index = index
        # None 表示调用时解析模块级 embed（可被测试 patch），而非定义期捕获对象
        self._embed_fn = embed_fn

    def search(
        self,
        query: str,
        top_k: int = 5,
        threshold: float = 0.2,
    ) -> list[dict[str, Any]]:
        """检索 top-k 文档切块，返回带相似度 + 来源 + 内容的字典列表。

        每项形如 ``{"document_id", "document_name", "chunk_index", "content",
        "similarity", "token_count"}``，按相似度降序。
        """
        fn = self._embed_fn if self._embed_fn is not None else embed
        vec = fn(query)
        results = self._index.search(vec, k=top_k)
        filtered = [(fid, sim) for fid, sim in results if sim >= threshold]
        if not filtered:
            return []

        sim_by_fid = dict(filtered)
        chunks = self._store.get_chunks_by_faiss_ids([fid for fid, _ in filtered])

        name_cache: dict[int, str] = {}
        out: list[dict[str, Any]] = []
        for c in chunks:
            fid = c["faiss_id"]
            if fid is None:
                continue
            doc_id = c["document_id"]
            if doc_id not in name_cache:
                doc = self._store.get_document(doc_id)
                name_cache[doc_id] = doc["filename"] if doc else f"doc-{doc_id}"
            out.append(
                {
                    "document_id": doc_id,
                    "document_name": name_cache[doc_id],
                    "chunk_index": c["chunk_index"],
                    "content": c["content"],
                    "similarity": sim_by_fid.get(fid, 0.0),
                    "token_count": c["token_count"],
                }
            )
        # `get_chunks_by_faiss_ids` 按 DB 顺序（document_id, chunk_index）返回，
        # 需按相似度降序重排，兑现 docstring「按相似度降序」契约。
        out.sort(key=lambda item: item["similarity"], reverse=True)
        return out
