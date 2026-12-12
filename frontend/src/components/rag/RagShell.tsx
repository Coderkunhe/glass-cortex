"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  RiBook2Line,
  RiDeleteBinLine,
  RiFileAddLine,
  RiFileTextLine,
  RiLoader4Line,
  RiLockLine,
  RiQuestionAnswerLine,
  RiSearchLine,
  RiSparkling2Line,
  RiUploadLine,
} from "@remixicon/react";
import { api, ApiClientError } from "@/lib/api/client";
import type {
  DocumentAskResponse,
  DocumentChunk,
  DocumentInfo,
  DocumentSearchResponse,
} from "@/lib/api/types";
import { fmtTimestamp } from "@/lib/formatTime";
import ErrorDisplay from "@/components/ui/ErrorDisplay";
import { StatBadge } from "@/components/ui/StatBadge";

/** 数值夹取到 [lo, hi] 闭区间。 */
function clamp(n: number, lo: number, hi: number): number {
  return Math.min(Math.max(n, lo), hi);
}

/**
 * RAG 外部文档库主组件——上传 / 列表 / 检索 / 问答四合一上手操作面。
 *
 * 左栏管理文档库（上传 + 列表 + 删除），右栏提供检索与文档问答。
 * 与记忆库隔离的独立向量索引，纯文本渲染答案（不做 Markdown 解析）。
 */
export default function RagShell() {
  // ── 开关状态（Phase 70 Batch 11：/rag 禁用态 UX）──
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<Error | null>(null);

  // ── 文档库状态 ──
  const [documents, setDocuments] = useState<DocumentInfo[] | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<Error | null>(null);

  // ── 上传状态 ──
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<Error | null>(null);

  // ── 检索状态 ──
  const [searchQuery, setSearchQuery] = useState("");
  const [searchTopK, setSearchTopK] = useState("5");
  const [searchThreshold, setSearchThreshold] = useState("0.2");
  const [searchResult, setSearchResult] =
    useState<DocumentSearchResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<Error | null>(null);

  // ── 问答状态 ──
  const [askQuery, setAskQuery] = useState("");
  const [askTopK, setAskTopK] = useState("5");
  const [askResult, setAskResult] = useState<DocumentAskResponse | null>(null);
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<Error | null>(null);
  const [askNoMatch, setAskNoMatch] = useState(false);

  // ── 删除状态 ──
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadDocuments = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      setDocuments(await api.listDocuments());
    } catch (err) {
      setListError(err instanceof Error ? err : new Error("加载文档库失败"));
    } finally {
      setListLoading(false);
    }
  }, []);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const status = await api.getDocumentLibraryStatus();
      setEnabled(status.enabled);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err : new Error("无法获取文档库状态"),
      );
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 对标 ProfileShell 加载模式
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!enabled) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 对标 ProfileShell 加载模式
    loadDocuments();
  }, [enabled, loadDocuments]);

  const handleUpload = async (file: File) => {
    if (uploading) return;
    setUploading(true);
    setUploadError(null);
    try {
      await api.uploadDocument(file);
      await loadDocuments();
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err
          : new Error("上传失败，请检查文件是否为 UTF-8 文本"),
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDelete = async (id: number) => {
    if (deletingId !== null) return;
    setDeletingId(id);
    setListError(null);
    try {
      await api.deleteDocument(id);
      await loadDocuments();
    } catch (err) {
      setListError(err instanceof Error ? err : new Error("删除失败，请稍后重试"));
    } finally {
      setDeletingId(null);
    }
  };

  const handleSearch = async () => {
    const query = searchQuery.trim();
    if (!query || searching) return;
    setSearching(true);
    setSearchError(null);
    try {
      setSearchResult(
        await api.searchDocuments({
          query,
          top_k: clamp(
            Number.isFinite(parseInt(searchTopK, 10)) ? parseInt(searchTopK, 10) : 5,
            1,
            50,
          ),
          // threshold 区分「空/非法输入（NaN → 默认 0.2）」与「合法 0（保持 0）」，
          // 避免 parseFloat("0") || 0.2 把 0 静默篡改成 0.2（审查发现，Phase 70 收尾）。
          threshold: clamp(
            Number.isFinite(parseFloat(searchThreshold))
              ? parseFloat(searchThreshold)
              : 0.2,
            0,
            1,
          ),
        }),
      );
    } catch (err) {
      setSearchError(err instanceof Error ? err : new Error("检索失败，请稍后重试"));
    } finally {
      setSearching(false);
    }
  };

  const handleAsk = async () => {
    const query = askQuery.trim();
    if (!query || asking) return;
    setAsking(true);
    setAskError(null);
    setAskNoMatch(false);
    try {
      setAskResult(
        await api.askDocuments({
          query,
          top_k: clamp(
            Number.isFinite(parseInt(askTopK, 10)) ? parseInt(askTopK, 10) : 5,
            1,
            20,
          ),
        }),
      );
    } catch (err) {
      // 404 = 文档库中没有相关片段（非错误，而是用户问了文档未覆盖的问题）
      if (err instanceof ApiClientError && err.status === 404) {
        setAskResult(null);
        setAskNoMatch(true);
      } else {
        setAskError(err instanceof Error ? err : new Error("问答失败，请稍后重试"));
      }
    } finally {
      setAsking(false);
    }
  };

  const totalChunks =
    documents?.reduce((sum, d) => sum + d.chunk_count, 0) ?? 0;

  // ── 页头（开关探测期 / 禁用态 / 正文共用）──
  const header = (
    <div className="shrink-0 px-gm-6 pt-gm-6 pb-gm-5 border-b border-border">
      <div className="flex items-center gap-gm-3 mb-gm-2">
        <RiBook2Line className="w-6 h-6 text-brand" />
        <h1 className="text-gm-xl font-bold text-text">文档库</h1>
      </div>
      <p className="text-gm-sm text-text-muted mb-gm-4">
        上传外部文档，让 AI 基于你的资料检索与问答——与记忆库隔离的独立向量索引。
      </p>
      <div className="flex flex-wrap gap-gm-4">
        <StatBadge variant="hero" label="篇文档" value={documents?.length ?? 0} />
        <StatBadge variant="hero" label="个片段" value={totalChunks} />
      </div>
    </div>
  );

  // ── 开关探测中 / 探测失败 / 禁用态：仅渲染页头 + 对应状态，隐藏操作控件 ──
  if (statusLoading || statusError || enabled === false) {
    return (
      <div className="flex flex-col h-full overflow-y-auto">
        {header}
        {statusLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-gm-2 py-gm-12">
            <RiLoader4Line className="w-6 h-6 animate-spin text-text-muted" />
            <p className="text-gm-xs text-text-muted">加载中…</p>
          </div>
        ) : statusError ? (
          <div className="flex-1 flex items-center justify-center px-gm-6 py-gm-12">
            <ErrorDisplay
              variant="card"
              error={statusError}
              onRetry={loadStatus}
            />
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-gm-3 px-gm-6 py-gm-12">
            <RiLockLine className="w-12 h-12 text-text-muted/40" />
            <h2 className="text-gm-base font-semibold text-text">
              文档库功能未启用
            </h2>
            <p className="max-w-md text-gm-sm text-text-muted">
              当前后端 DOCUMENTS__ENABLED=0，文档库不可用。请在 .env 中设置
              DOCUMENTS__ENABLED=1 并重启后端后刷新本页。
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      {header}

      {/* ── 上传错误横幅 ── */}
      {uploadError && (
        <div className="shrink-0 mx-gm-6 mt-gm-4">
          <ErrorDisplay variant="inline" error={uploadError} />
        </div>
      )}

      {/* ── 两栏主体 ── */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-0">
        {/* ═══ 左栏：文档管理 ═══ */}
        <div className="flex flex-col border-r border-border">
          <div className="shrink-0 flex items-center gap-gm-2 px-gm-5 pt-gm-5 pb-gm-3">
            <RiFileTextLine className="w-4 h-4 text-text-muted" />
            <h2 className="text-gm-sm font-semibold text-text-secondary flex-1">
              文档管理
            </h2>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="shrink-0 flex items-center gap-gm-1 rounded-gm-sm bg-surface-elevated border border-border hover:border-brand/40 px-gm-2_5 py-gm-1 text-gm-xs text-text-secondary hover:text-brand transition-colors focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
            >
              {uploading ? (
                <RiLoader4Line className="w-3_5 h-3_5 animate-spin" />
              ) : (
                <RiUploadLine className="w-3_5 h-3_5" />
              )}
              上传
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,text/plain,text/markdown"
              className="hidden"
              aria-label="上传文档文件"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUpload(file);
              }}
            />
          </div>

          <div className="flex-1 overflow-y-auto px-gm-4 pb-gm-4 space-y-gm-1">
            {listLoading ? (
              <div className="flex flex-col items-center justify-center gap-gm-2 py-gm-8">
                <RiLoader4Line className="w-6 h-6 animate-spin text-text-muted" />
                <p className="text-gm-xs text-text-muted">加载中…</p>
              </div>
            ) : listError ? (
              <ErrorDisplay variant="card" error={listError} onRetry={loadDocuments} />
            ) : documents && documents.length > 0 ? (
              documents.map((doc) => (
                <div
                  key={doc.id}
                  className="group flex items-center gap-gm-2 rounded-gm-sm px-gm-3 py-gm-2 hover:bg-surface transition-colors"
                >
                  <RiFileTextLine className="w-4 h-4 shrink-0 text-text-muted" />
                  <div className="flex-1 min-w-0">
                    <p
                      className="text-gm-sm font-medium text-text truncate"
                      title={doc.filename}
                    >
                      {doc.filename}
                    </p>
                    <p className="text-gm-xs text-text-muted">
                      {doc.chunk_count} 片段 · {fmtTimestamp(doc.created_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(doc.id)}
                    disabled={deletingId !== null}
                    aria-label={`删除 ${doc.filename}`}
                    className="p-gm-1 rounded-gm-xs text-text-muted hover:text-danger hover:bg-danger/10 transition-colors focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none active:scale-[0.98] disabled:opacity-50"
                  >
                    {deletingId === doc.id ? (
                      <RiLoader4Line className="w-3_5 h-3_5 animate-spin" />
                    ) : (
                      <RiDeleteBinLine className="w-3_5 h-3_5" />
                    )}
                  </button>
                </div>
              ))
            ) : (
              <div className="flex flex-col items-center justify-center text-center gap-gm-3 py-gm-10">
                <RiFileAddLine className="w-10 h-10 text-text-muted/40" />
                <p className="text-gm-sm text-text-muted">暂无文档</p>
                <p className="text-gm-xs text-text-muted/60">
                  点击「上传」添加第一个 UTF-8 文本文件
                </p>
              </div>
            )}
          </div>
        </div>

        {/* ═══ 右栏：检索 + 问答 ═══ */}
        <div className="flex flex-col min-w-0">
          {/* ── 检索面板 ── */}
          <section className="shrink-0 border-b border-border px-gm-6 py-gm-5">
            <div className="flex items-center gap-gm-2 mb-gm-3">
              <RiSearchLine className="w-4 h-4 text-text-muted" />
              <h2 className="text-gm-sm font-semibold text-text-secondary">检索</h2>
            </div>
            <div className="flex flex-col sm:flex-row gap-gm-2 mb-gm-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleSearch();
                }}
                placeholder="输入查询文本…"
                aria-label="检索查询"
                className="flex-1 min-w-0 rounded-gm-sm border border-border bg-surface px-gm-3 py-gm-2 text-gm-sm text-text placeholder:text-text-muted focus:border-brand/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSearch}
                disabled={searching || !searchQuery.trim()}
                className="shrink-0 flex items-center gap-gm-1 rounded-gm-sm bg-brand text-text-inverse px-gm-4 py-gm-2 text-gm-sm font-medium hover:brightness-105 active:scale-[0.98] transition-all disabled:opacity-50 disabled:pointer-events-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
              >
                {searching ? (
                  <RiLoader4Line className="w-4 h-4 animate-spin" />
                ) : (
                  <RiSearchLine className="w-4 h-4" />
                )}
                检索
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-gm-4">
              <label className="flex items-center gap-gm-2 text-gm-xs text-text-muted">
                片段数
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={searchTopK}
                  onChange={(e) => setSearchTopK(e.target.value)}
                  aria-label="检索片段数"
                  className="w-16 rounded-gm-sm border border-border bg-surface px-gm-2 py-gm-1 text-gm-xs text-text focus:border-brand/60 focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-gm-2 text-gm-xs text-text-muted">
                相似度阈值
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={searchThreshold}
                  onChange={(e) => setSearchThreshold(e.target.value)}
                  aria-label="相似度阈值"
                  className="w-20 rounded-gm-sm border border-border bg-surface px-gm-2 py-gm-1 text-gm-xs text-text focus:border-brand/60 focus:outline-none"
                />
              </label>
            </div>

            {searchError && (
              <div className="mt-gm-3">
                <ErrorDisplay variant="inline" error={searchError} />
              </div>
            )}

            {searchResult &&
              (searchResult.count === 0 ? (
                <p className="mt-gm-3 text-gm-xs text-text-muted">
                  没有命中相关片段，尝试降低相似度阈值。
                </p>
              ) : (
                <div className="mt-gm-3">
                  <ChunkList chunks={searchResult.chunks} />
                </div>
              ))}
          </section>

          {/* ── 问答面板 ── */}
          <section className="flex-1 px-gm-6 py-gm-5">
            <div className="flex items-center gap-gm-2 mb-gm-3">
              <RiQuestionAnswerLine className="w-4 h-4 text-text-muted" />
              <h2 className="text-gm-sm font-semibold text-text-secondary">问答</h2>
            </div>
            <div className="flex flex-col sm:flex-row gap-gm-2 mb-gm-3">
              <input
                type="text"
                value={askQuery}
                onChange={(e) => setAskQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleAsk();
                }}
                placeholder="基于文档提问…"
                aria-label="问答问题"
                className="flex-1 min-w-0 rounded-gm-sm border border-border bg-surface px-gm-3 py-gm-2 text-gm-sm text-text placeholder:text-text-muted focus:border-brand/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAsk}
                disabled={asking || !askQuery.trim()}
                className="shrink-0 flex items-center gap-gm-1 rounded-gm-sm bg-brand text-text-inverse px-gm-4 py-gm-2 text-gm-sm font-medium hover:brightness-105 active:scale-[0.98] transition-all disabled:opacity-50 disabled:pointer-events-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
              >
                {asking ? (
                  <RiLoader4Line className="w-4 h-4 animate-spin" />
                ) : (
                  <RiSparkling2Line className="w-4 h-4" />
                )}
                提问
              </button>
            </div>
            <div className="flex items-center gap-gm-2">
              <label className="flex items-center gap-gm-2 text-gm-xs text-text-muted">
                引用片段数
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={askTopK}
                  onChange={(e) => setAskTopK(e.target.value)}
                  aria-label="引用片段数"
                  className="w-16 rounded-gm-sm border border-border bg-surface px-gm-2 py-gm-1 text-gm-xs text-text focus:border-brand/60 focus:outline-none"
                />
              </label>
            </div>

            {askNoMatch && (
              <p className="mt-gm-3 text-gm-xs text-text-muted">
                文档库中没有相关片段——先上传文档，或换个问题试试。
              </p>
            )}

            {askError && (
              <div className="mt-gm-3">
                <ErrorDisplay variant="inline" error={askError} />
              </div>
            )}

            {askResult && (
              <div className="mt-gm-4 rounded-gm-sm border border-border bg-surface-elevated p-gm-4">
                <p className="text-gm-sm text-text whitespace-pre-wrap leading-relaxed">
                  {askResult.answer}
                </p>
                {askResult.chunks.length > 0 && (
                  <div className="mt-gm-3 border-t border-border pt-gm-3">
                    <p className="text-gm-xs font-semibold text-text-muted mb-gm-2">
                      引用来源
                    </p>
                    <ChunkList chunks={askResult.chunks} />
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/**
 * 检索命中的切块列表。
 *
 * 每个切块展示来源（文档名#片段号）+ 相似度百分比 + 内容片段。
 */
function ChunkList({ chunks }: { chunks: DocumentChunk[] }) {
  return (
    <ul className="space-y-gm-2">
      {chunks.map((c, i) => (
        <li
          key={`${c.document_id}-${c.chunk_index}-${i}`}
          className="rounded-gm-sm border border-border bg-surface-elevated p-gm-3"
        >
          <div className="flex items-center gap-gm-2 mb-gm-1">
            <span className="text-gm-xs font-medium text-brand truncate">
              {c.document_name}#{c.chunk_index}
            </span>
            <span className="ml-auto shrink-0 text-gm-xs text-text-muted tabular-nums">
              {(c.similarity * 100).toFixed(0)}%
            </span>
          </div>
          <p className="text-gm-xs text-text-secondary whitespace-pre-wrap">
            {c.content}
          </p>
        </li>
      ))}
    </ul>
  );
}
