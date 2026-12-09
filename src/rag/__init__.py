"""RAG 外部文档库——第六支柱（Phase 70）。

用户上传文档 → 切块 → 向量化 → 检索 → 增强生成。与记忆系统（episode/fact）
并列，但语义不同：文档是用户主动喂入的外部知识，无时间衰减、无置信度。
"""

from __future__ import annotations

from src.rag.document_index import get_document_index, save_document_index
from src.rag.document_indexer import DocumentIndexer, chunk_text
from src.rag.document_retriever import DocumentRetriever
from src.rag.document_store import DocumentChunkRow, DocumentRow, DocumentStore

__all__ = [
    "DocumentStore",
    "DocumentRow",
    "DocumentChunkRow",
    "DocumentIndexer",
    "DocumentRetriever",
    "get_document_index",
    "save_document_index",
    "chunk_text",
]
