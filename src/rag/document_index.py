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

# 当前 usearch 二进制格式的 magic 字节及偏移（Phase 70 Batch 9）。
# 文件头结构：version(4B) + config(4B) + "usearch"(7B) + ...，magic 在偏移 8。
_USEARCH_MAGIC = b"usearch"
_USEARCH_MAGIC_OFFSET = 8


def _is_valid_usearch_index(path: Path) -> bool:
    """校验索引文件是否为当前 usearch 格式（magic 字节）。

    Phase 70 Batch 9（I-159 根因）：损坏/旧格式的 ``documents.usearch``
    会被 ``load_index_from_path`` 静默读入（``size`` 报 0），随后 ``add_many``
    触发 native SIGSEGV——Python try/except 抓不到，故必须在 load 前做字节级校验。
    """
    try:
        with path.open("rb") as f:
            header = f.read(_USEARCH_MAGIC_OFFSET + len(_USEARCH_MAGIC))
    except OSError:
        return False
    return (
        header[_USEARCH_MAGIC_OFFSET : _USEARCH_MAGIC_OFFSET + len(_USEARCH_MAGIC)]
        == _USEARCH_MAGIC
    )


def get_document_index() -> IndexManager:
    """返回当前 profile 的文档向量索引（懒加载，路径变化时重载）。

    独立于记忆索引（faiss_id 实例内自增，混用会跨域串扰），
    首次访问创建空索引，文件存在则从磁盘加载。
    损坏/旧格式的索引文件会被删除并重建（文档可重新上传，无数据损失）。
    """
    global _DOC_INDEX, _DOC_INDEX_PATH
    path = str(settings.resolved_documents_index_path)
    if _DOC_INDEX is None or _DOC_INDEX_PATH != path:
        _DOC_INDEX = IndexManager()
        p = Path(path)
        if p.exists() and _is_valid_usearch_index(p):
            _DOC_INDEX.load(path)
        elif p.exists():
            # 损坏/不兼容索引——删除 + 伴随 .vecs，重建空索引
            p.unlink(missing_ok=True)
            Path(str(p.with_suffix(".vecs"))).unlink(missing_ok=True)
        _DOC_INDEX_PATH = path
    return _DOC_INDEX


def save_document_index() -> None:
    """把文档向量索引持久化到磁盘（上传/删除后调用，即时落盘）。"""
    global _DOC_INDEX, _DOC_INDEX_PATH
    if _DOC_INDEX is None or _DOC_INDEX_PATH is None:
        return
    Path(_DOC_INDEX_PATH).parent.mkdir(parents=True, exist_ok=True)
    _DOC_INDEX.save(_DOC_INDEX_PATH)
