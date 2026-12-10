"""文档向量索引懒加载 + 损坏文件自愈测试。

Phase 70 Batch 9（I-159 根因）：损坏/旧格式的 ``documents.usearch`` 会被
usearch ``load_index_from_path`` 静默读入，随后 ``add_many`` 触发 native
SIGSEGV。测试覆盖 magic 字节校验 + ``get_document_index`` 的损坏文件删除重建。
"""

from __future__ import annotations

from pathlib import Path
from unittest.mock import MagicMock

import pytest

import src.rag.document_index as di
from src.memory.index import IndexManager


def test_valid_usearch_file_passes_magic_check(tmp_path: Path) -> None:
    """合法 usearch 索引文件（含 magic 字节）应通过校验。"""
    valid = tmp_path / "valid.usearch"
    IndexManager().save(str(valid))
    assert di._is_valid_usearch_index(valid) is True


def test_corrupt_usearch_file_fails_magic_check(tmp_path: Path) -> None:
    """旧格式/损坏文件（无 usearch magic）应被判定为无效。"""
    corrupt = tmp_path / "corrupt.usearch"
    corrupt.write_bytes(b"\x01\x00\x00\x00\x00\x06\x00\x00" + b"\x00" * 100)
    assert di._is_valid_usearch_index(corrupt) is False


def test_empty_and_missing_files_fail_magic_check(tmp_path: Path) -> None:
    """空文件与不存在文件均应判定为无效。"""
    empty = tmp_path / "empty.usearch"
    empty.write_bytes(b"")
    assert di._is_valid_usearch_index(empty) is False
    assert di._is_valid_usearch_index(tmp_path / "missing.usearch") is False


def test_get_document_index_deletes_corrupt_index(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    """损坏索引文件应被删除 + 重建空索引，而非 load 后段错误。"""
    monkeypatch.setattr(di, "_DOC_INDEX", None)
    monkeypatch.setattr(di, "_DOC_INDEX_PATH", None)

    corrupt = tmp_path / "documents.usearch"
    corrupt.write_bytes(b"\x01\x00\x00\x00\x00\x06\x00\x00" + b"\x00" * 100)
    vecs = tmp_path / "documents.vecs"
    vecs.write_bytes(b"stale")

    mock_settings = MagicMock()
    mock_settings.resolved_documents_index_path = corrupt
    monkeypatch.setattr(di, "settings", mock_settings)

    idx = di.get_document_index()

    assert corrupt.exists() is False
    assert vecs.exists() is False
    assert idx.index.size == 0


def test_get_document_index_loads_valid_index(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    """合法索引文件应被正常加载，且不被删除。"""
    monkeypatch.setattr(di, "_DOC_INDEX", None)
    monkeypatch.setattr(di, "_DOC_INDEX_PATH", None)

    valid = tmp_path / "documents.usearch"
    IndexManager().save(str(valid))

    mock_settings = MagicMock()
    mock_settings.resolved_documents_index_path = valid
    monkeypatch.setattr(di, "settings", mock_settings)

    idx = di.get_document_index()

    assert valid.exists() is True
    assert idx.index.size == 0
