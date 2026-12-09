"""文档向量索引单例——独立于记忆索引的 usearch 实例。

懒加载 + 按路径失效：首次访问或 profile 切换（路径变化）时重建/重载，
保证与当前 profile 的 documents.usearch 对齐。上传/删除后即时 save 持久化。
"""

from __future__ import annotations

from pathlib import Path

from src.config import settings
from src.memory.index import IndexManager

_DOC_INDEX: IndexManager | None = None
_DOC_INDEX_PATH: str | None = None


def get_document_index() -> IndexManager:
    """返回当前 profile 的文档向量索引（懒加载，路径变化时重载）。

    独立于记忆索引（faiss_id 实例内自增，混用会跨域串扰），
    首次访问创建空索引，文件存在则从磁盘加载。
    """
    global _DOC_INDEX, _DOC_INDEX_PATH
    path = str(settings.resolved_documents_index_path)
    if _DOC_INDEX is None or _DOC_INDEX_PATH != path:
        _DOC_INDEX = IndexManager()
        if Path(path).exists():
            _DOC_INDEX.load(path)
        _DOC_INDEX_PATH = path
    return _DOC_INDEX


def save_document_index() -> None:
    """把文档向量索引持久化到磁盘（上传/删除后调用，即时落盘）。"""
    global _DOC_INDEX, _DOC_INDEX_PATH
    if _DOC_INDEX is None or _DOC_INDEX_PATH is None:
        return
    Path(_DOC_INDEX_PATH).parent.mkdir(parents=True, exist_ok=True)
    _DOC_INDEX.save(_DOC_INDEX_PATH)
