"""文档切块 + 向量化 + 入库。

把用户上传的原始文本切成重叠块，批量 embedding 后写入独立 usearch 索引，
每块回写 faiss_id 到 document_chunks 表。
"""

from __future__ import annotations

from src.config import settings
from src.embed import embed
from src.memory.index import IndexManager
from src.rag.document_store import DocumentStore


def chunk_text(
    text: str,
    chunk_size: int = settings.documents.chunk_size,
    chunk_overlap: int = settings.documents.chunk_overlap,
) -> list[str]:
    """把文本切成重叠字符块。

    相邻块重叠 ``chunk_overlap`` 字符，避免句子在边界处被截断而丢失跨块语义。
    空文本返回空列表。``chunk_overlap >= chunk_size`` 会抛 ValueError。
    """
    text = text.strip()
    if not text:
        return []
    if chunk_overlap >= chunk_size:
        raise ValueError(f"chunk_overlap ({chunk_overlap}) must be < chunk_size ({chunk_size})")
    chunks: list[str] = []
    start = 0
    n = len(text)
    while start < n:
        end = min(start + chunk_size, n)
        chunks.append(text[start:end])
        if end >= n:
            break
        start = end - chunk_overlap
    return chunks


def _estimate_tokens(text: str) -> int:
    """粗略估算 token 数（约 4 字符/token），用于展示元数据。"""
    return max(1, len(text) // 4)


class DocumentIndexer:
    """文档入库管线：切块 → embedding → 写 usearch → 回写 chunk 行。"""

    def __init__(self, store: DocumentStore, index: IndexManager) -> None:
        self._store = store
        self._index = index

    def index_document(self, document_id: int, content: str) -> int:
        """切块并入库一个文档，返回写入的 chunk 数。

        批量 embedding 一次完成（走 ``embed(list)``，不污染单文本缓存）。
        向量写入独立 usearch 索引后，每块回写 faiss_id 到 document_chunks。
        """
        chunks = chunk_text(content)
        if not chunks:
            return 0
        vectors = embed(chunks)
        faiss_ids = self._index.add(vectors)
        for i, (chunk, faiss_id) in enumerate(zip(chunks, faiss_ids, strict=True)):
            self._store.add_chunk(
                document_id=document_id,
                chunk_index=i,
                content=chunk,
                faiss_id=faiss_id,
                token_count=_estimate_tokens(chunk),
            )
        self._store.set_chunk_count(document_id, len(chunks))
        return len(chunks)
