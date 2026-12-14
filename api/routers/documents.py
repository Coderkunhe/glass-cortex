"""RAG 外部文档库端点——文档上传/列表/检索/问答/删除。

Phase 70：首个 multipart 上传端点。文档向量走独立 usearch 索引
（get_document_index），与记忆索引隔离。
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, HTTPException, UploadFile

from api.dependencies import ApiKeyDep, EnginesDep, RateLimitDep
from api.schemas import (
    DocumentAskRequest,
    DocumentAskResponse,
    DocumentChunk,
    DocumentInfo,
    DocumentLibraryStatus,
    DocumentSearchRequest,
    DocumentSearchResponse,
    DocumentUploadResponse,
)
from src.config import settings
from src.rag import (
    DocumentIndexer,
    DocumentRetriever,
    DocumentStore,
    get_document_index,
    save_document_index,
)

router = APIRouter(prefix="/documents", tags=["documents"])


def _doc_store(engines: Any) -> DocumentStore:
    """从 engines 解包 MemoryStore 并包装成 DocumentStore。"""
    store, *_rest = engines
    return DocumentStore(store)


def _require_documents_enabled() -> None:
    """文档库总开关关闭时拒绝访问——返回 503（功能未启用）。

    ``document_library_enabled`` 为惰性 property（读 ``DOCUMENTS__ENABLED`` env），
    故此处请求时惰性 import，使 .env / shell env 的运行态变更即时生效
    （对齐 chat.py grounding 门控的同款惰性读模式）。总开关关闭时，
    list/upload/search/ask/delete 五个端点一律不可用。
    """
    from src.config import settings as app_settings  # noqa: PLC0415

    if not app_settings.document_library_enabled:
        raise HTTPException(
            status_code=503,
            detail="文档库功能未启用（DOCUMENTS__ENABLED=0）",
        )


@router.get("", response_model=list[DocumentInfo])
def list_documents(engines: Any = EnginesDep) -> list[DocumentInfo]:
    """列出全部文档，按创建时间倒序。"""
    _require_documents_enabled()
    return [DocumentInfo(**d) for d in _doc_store(engines).list_documents()]


@router.get("/status", response_model=DocumentLibraryStatus)
def document_library_status() -> DocumentLibraryStatus:
    """文档库开关状态——前端 /rag 页据此渲染禁用态，而非逐操作撞 503。

    此端点**不设** ``_require_documents_enabled`` 门禁（否则开关关闭时自身也
    503，前端无从探测开关状态）。惰性读 ``settings.document_library_enabled``，
    与五端点门禁同款运行态 env 即时生效语义。
    """
    from src.config import settings as app_settings  # noqa: PLC0415

    return DocumentLibraryStatus(enabled=app_settings.document_library_enabled)


def _validate_upload(filename: str) -> None:
    """校验上传文件扩展名——拒绝非文本类型（防 upload DoS，Phase 70 审查发现）。

    扩展名白名单来自 ``settings.documents.allowed_extensions``；二进制/非文本
    文件（``.exe``/``.pdf``/``.zip`` 等）在上传读入内存前即被拒绝。
    """
    suffix = Path(filename).suffix.lower()
    if suffix not in settings.documents.allowed_extensions:
        raise HTTPException(
            status_code=400,
            detail=f"不支持的文件类型 {suffix or '(无扩展名)'}，仅支持文本文件",
        )


@router.post("/upload", response_model=DocumentUploadResponse, dependencies=[ApiKeyDep])
async def upload_document(
    file: UploadFile = File(...),  # noqa: B008
    engines: Any = EnginesDep,
) -> DocumentUploadResponse:
    """上传一个文档（UTF-8 文本），切块 + 向量化 + 入库。"""
    _require_documents_enabled()

    filename = file.filename or "untitled.txt"
    _validate_upload(filename)

    # 分块读入并累计大小，超上限即 413——避免 `await file.read()` 全量读入
    # 内存造成 DoS（Phase 70 审查发现）。
    max_bytes = settings.documents.max_upload_bytes
    chunks: list[bytes] = []
    total = 0
    while chunk := await file.read(64 * 1024):
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(status_code=413, detail=f"文档超过大小上限 {max_bytes} 字节")
        chunks.append(chunk)
    raw = b"".join(chunks)

    try:
        content = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="仅支持 UTF-8 编码的文本文件") from exc

    docs = _doc_store(engines)
    indexer = DocumentIndexer(docs, get_document_index())

    doc_id = docs.add_document(filename)
    chunk_count = indexer.index_document(doc_id, content)
    save_document_index()

    return DocumentUploadResponse(
        document_id=doc_id,
        filename=filename,
        chunk_count=chunk_count,
    )


@router.post("/search", response_model=DocumentSearchResponse)
def search_documents(
    body: DocumentSearchRequest,
    engines: Any = EnginesDep,
) -> DocumentSearchResponse:
    """检索文档切块，返回带相似度的命中列表。"""
    _require_documents_enabled()
    docs = _doc_store(engines)
    retriever = DocumentRetriever(docs, get_document_index())
    chunks = retriever.search(body.query, top_k=body.top_k, threshold=body.threshold)
    return DocumentSearchResponse(
        query=body.query,
        chunks=[DocumentChunk(**c) for c in chunks],
        count=len(chunks),
    )


@router.post("/ask", response_model=DocumentAskResponse, dependencies=[RateLimitDep])
def ask_documents(
    body: DocumentAskRequest,
    engines: Any = EnginesDep,
) -> DocumentAskResponse:
    """检索 + 增强生成——基于文档片段回答问题，引用来源。"""
    _require_documents_enabled()
    docs = _doc_store(engines)
    retriever = DocumentRetriever(docs, get_document_index())
    chunks = retriever.search(
        body.query,
        top_k=body.top_k,
        threshold=settings.documents.similarity_threshold,
    )
    if not chunks:
        raise HTTPException(status_code=404, detail="文档库中没有相关片段")

    chunk_models = [DocumentChunk(**c) for c in chunks]
    context = "\n\n".join(f"[{c.document_name}#{c.chunk_index}]\n{c.content}" for c in chunk_models)
    system_prompt = (
        "你是文档问答助手。只基于用户提供的文档片段回答问题，"
        "并在引用处标注来源 [文档名#片段号]。片段不足以回答时明说不知道。"
        "用简洁的纯文本回答，不要使用 Markdown 格式（如 ** 加粗、# 标题、列表符号）。"
    )
    user_prompt = f"文档片段：\n{context}\n\n用户问题：{body.query}"

    _store, _idx, _recall, _forget, chat, _ledger, _planner = engines
    try:
        response = chat.client.chat.completions.create(
            model=settings.llm_model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            max_tokens=settings.llm_max_tokens,
            temperature=settings.llm_temperature,
        )
        answer = response.choices[0].message.content or ""
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"文档问答生成失败: {exc}") from exc

    return DocumentAskResponse(query=body.query, answer=answer, chunks=chunk_models)


@router.delete("/{document_id}", response_model=DocumentInfo, dependencies=[ApiKeyDep])
def delete_document(
    document_id: int,
    engines: Any = EnginesDep,
) -> DocumentInfo:
    """删除文档 + 级联删 chunk，并从向量索引移除。"""
    _require_documents_enabled()
    docs = _doc_store(engines)
    doc = docs.get_document(document_id)
    if doc is None:
        raise HTTPException(status_code=404, detail=f"文档 {document_id} 不存在")

    faiss_ids = docs.delete_document(document_id)
    if faiss_ids:
        get_document_index().remove_faiss_ids(faiss_ids)
        save_document_index()

    return DocumentInfo(**doc)
