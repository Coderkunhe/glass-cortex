"use client";

import { useCallback, useEffect, useState } from "react";
import {
  RiBracesLine,
  RiLoader4Line,
  RiPlayLine,
  RiPlug2Line,
  RiToolsLine,
} from "@remixicon/react";
import { api, ApiClientError } from "@/lib/api/client";
import type { McpToolCallResponse, McpToolInfo } from "@/lib/api/types";
import ErrorDisplay from "@/components/ui/ErrorDisplay";
import { StatBadge } from "@/components/ui/StatBadge";

/** 数值夹取到 [lo, hi] 闭区间。 */
function clamp(n: number, lo: number, hi: number): number {
  return Math.min(Math.max(n, lo), hi);
}

/** 从工具 inputSchema 提取参数清单——用于注册表卡片展示参数名与描述。 */
function inputSchemaParams(
  schema: Record<string, unknown>,
): { name: string; desc: string }[] {
  const props = schema.properties;
  if (!props || typeof props !== "object") return [];
  return Object.entries(props as Record<string, unknown>).map(([name, def]) => ({
    name,
    desc:
      typeof def === "object" && def !== null && "description" in def
        ? String((def as { description: unknown }).description)
        : "",
  }));
}

/**
 * MCP 工具沙盒主组件——工具注册表 + 手动工具调用二合一透明化面板。
 *
 * 左栏展示服务端暴露的工具注册表（GET /mcp/tools），右栏提供手动工具调用
 * （POST /mcp/call）：选择工具 → 填参数 → 触发调用 → 查看原始结果。
 * 教学 MCP 结构的两个核心概念——「工具清单」与「工具调用」，零 mcp 依赖。
 */
export default function McpShell() {
  // ── 工具注册表状态 ──
  const [tools, setTools] = useState<McpToolInfo[] | null>(null);
  const [toolsLoading, setToolsLoading] = useState(true);
  const [toolsError, setToolsError] = useState<Error | null>(null);

  // ── 工具调用状态 ──
  const [selectedTool, setSelectedTool] = useState("memory_search");
  const [query, setQuery] = useState("");
  const [topK, setTopK] = useState("5");
  const [threshold, setThreshold] = useState("0.1");
  const [result, setResult] = useState<McpToolCallResponse | null>(null);
  const [calling, setCalling] = useState(false);
  const [callError, setCallError] = useState<Error | null>(null);
  const [docDisabled, setDocDisabled] = useState(false);

  const loadTools = useCallback(async () => {
    setToolsLoading(true);
    setToolsError(null);
    try {
      setTools(await api.listMcpTools());
    } catch (err) {
      setToolsError(
        err instanceof Error ? err : new Error("加载工具注册表失败"),
      );
    } finally {
      setToolsLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 对标 ProfileShell 加载模式
    loadTools();
  }, [loadTools]);

  /** 切换工具——重置阈值默认值（memory_search 0.1 / document_search 0.2）。 */
  const handleSelectTool = (name: string) => {
    setSelectedTool(name);
    setThreshold(name === "document_search" ? "0.2" : "0.1");
    setResult(null);
    setCallError(null);
    setDocDisabled(false);
  };

  const handleCall = async () => {
    const q = query.trim();
    if (!q || calling) return;
    setCalling(true);
    setCallError(null);
    setDocDisabled(false);
    setResult(null);
    try {
      const res = await api.callMcpTool({
        tool_name: selectedTool,
        arguments: {
          query: q,
          // top_k 同理：区分「空/非法输入（NaN → 默认 5）」与「合法 0（clamp 到 1）」，
          // 避免 parseInt("0") || 5 把 0 静默篡改成 5（与 threshold 同款真值坑）。
          top_k: clamp(
            Number.isFinite(parseInt(topK, 10)) ? parseInt(topK, 10) : 5,
            1,
            50,
          ),
          // threshold 区分「空/非法输入（NaN → 按工具默认 0.1/0.2）」与「合法 0（保持 0）」，
          // 避免 parseFloat("0") || 0.2 把 0 静默篡改成 0.2（审查发现，Phase 71 收尾）。
          threshold: clamp(
            Number.isFinite(parseFloat(threshold))
              ? parseFloat(threshold)
              : (selectedTool === "document_search" ? 0.2 : 0.1),
            0,
            1,
          ),
        },
      });
      setResult(res);
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.status === 503 &&
        selectedTool === "document_search"
      ) {
        setDocDisabled(true);
      } else {
        setCallError(
          err instanceof Error ? err : new Error("工具调用失败，请稍后重试"),
        );
      }
    } finally {
      setCalling(false);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      {/* ── 页头 ── */}
      <div className="shrink-0 px-gm-6 pt-gm-6 pb-gm-5 border-b border-border">
        <div className="flex items-center gap-gm-3 mb-gm-2">
          <RiToolsLine className="w-6 h-6 text-brand" />
          <h1 className="text-gm-xl font-bold text-text">MCP 工具</h1>
        </div>
        <p className="text-gm-sm text-text-muted mb-gm-4">
          透明化 AI 的工具调用——查看服务端暴露的工具注册表，手动触发一次工具调用并查看原始结果。
        </p>
        <div className="flex flex-wrap gap-gm-4">
          <StatBadge variant="hero" label="个工具" value={tools?.length ?? 0} />
        </div>
      </div>

      {/* ── 两栏主体 ── */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-0">
        {/* ═══ 左栏：工具注册表 ═══ */}
        <div className="flex flex-col border-r border-border">
          <div className="shrink-0 flex items-center gap-gm-2 px-gm-5 pt-gm-5 pb-gm-3">
            <RiPlug2Line className="w-4 h-4 text-text-muted" />
            <h2 className="text-gm-sm font-semibold text-text-secondary flex-1">
              工具注册表
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto px-gm-4 pb-gm-4 space-y-gm-2">
            {toolsLoading ? (
              <div className="flex flex-col items-center justify-center gap-gm-2 py-gm-8">
                <RiLoader4Line className="w-6 h-6 animate-spin text-text-muted" />
                <p className="text-gm-xs text-text-muted">加载中…</p>
              </div>
            ) : toolsError ? (
              <ErrorDisplay variant="card" error={toolsError} onRetry={loadTools} />
            ) : tools && tools.length > 0 ? (
              tools.map((tool) => (
                <div
                  key={tool.name}
                  className="rounded-gm-sm border border-border bg-surface-elevated p-gm-3"
                >
                  <div className="flex items-center gap-gm-2 mb-gm-1">
                    <RiBracesLine className="w-4 h-4 shrink-0 text-brand" />
                    <span className="text-gm-sm font-medium text-text truncate">
                      {tool.name}
                    </span>
                  </div>
                  <p className="text-gm-xs text-text-secondary mb-gm-2">
                    {tool.description}
                  </p>
                  <ul className="space-y-gm-1">
                    {inputSchemaParams(tool.inputSchema).map((p) => (
                      <li
                        key={p.name}
                        className="flex items-baseline gap-gm-2 text-gm-xs"
                      >
                        <code className="shrink-0 text-brand">{p.name}</code>
                        {p.desc && (
                          <span className="text-text-muted truncate">
                            {p.desc}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            ) : (
              <div className="flex flex-col items-center justify-center text-center gap-gm-3 py-gm-10">
                <RiToolsLine className="w-10 h-10 text-text-muted/40" />
                <p className="text-gm-sm text-text-muted">暂无工具</p>
              </div>
            )}
          </div>
        </div>

        {/* ═══ 右栏：工具调用 ═══ */}
        <div className="flex flex-col min-w-0">
          <section className="shrink-0 border-b border-border px-gm-6 py-gm-5">
            <div className="flex items-center gap-gm-2 mb-gm-3">
              <RiPlayLine className="w-4 h-4 text-text-muted" />
              <h2 className="text-gm-sm font-semibold text-text-secondary">
                工具调用
              </h2>
            </div>

            {/* 工具选择 */}
            <div className="flex flex-wrap gap-gm-2 mb-gm-3">
              {tools?.map((tool) => (
                <button
                  key={tool.name}
                  type="button"
                  onClick={() => handleSelectTool(tool.name)}
                  aria-pressed={selectedTool === tool.name}
                  className={
                    selectedTool === tool.name
                      ? "rounded-gm-sm border border-brand bg-brand-50/50 px-gm-3 py-gm-1 text-gm-xs text-brand font-medium transition-all focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none active:scale-[0.98]"
                      : "rounded-gm-sm border border-border bg-surface px-gm-3 py-gm-1 text-gm-xs text-text-muted hover:text-text-secondary hover:border-brand/40 transition-all focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none active:scale-[0.98]"
                  }
                >
                  {tool.name}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-gm-2 mb-gm-3">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleCall();
                }}
                placeholder="输入查询文本…"
                aria-label="工具查询"
                className="flex-1 min-w-0 rounded-gm-sm border border-border bg-surface px-gm-3 py-gm-2 text-gm-sm text-text placeholder:text-text-muted focus:border-brand/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCall}
                disabled={calling || !query.trim()}
                className="shrink-0 flex items-center gap-gm-1 rounded-gm-sm bg-brand text-text-inverse px-gm-4 py-gm-2 text-gm-sm font-medium hover:brightness-105 active:scale-[0.98] transition-all disabled:opacity-50 disabled:pointer-events-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:outline-none"
              >
                {calling ? (
                  <RiLoader4Line className="w-4 h-4 animate-spin" />
                ) : (
                  <RiPlayLine className="w-4 h-4" />
                )}
                调用
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-gm-4">
              <label className="flex items-center gap-gm-2 text-gm-xs text-text-muted">
                返回条数
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={topK}
                  onChange={(e) => setTopK(e.target.value)}
                  aria-label="返回条数"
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
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  aria-label="相似度阈值"
                  className="w-20 rounded-gm-sm border border-border bg-surface px-gm-2 py-gm-1 text-gm-xs text-text focus:border-brand/60 focus:outline-none"
                />
              </label>
            </div>

            {docDisabled && (
              <p className="mt-gm-3 text-gm-xs text-text-muted">
                文档库功能未启用（DOCUMENTS__ENABLED=0）——请启用后重试。
              </p>
            )}

            {callError && (
              <div className="mt-gm-3">
                <ErrorDisplay variant="inline" error={callError} />
              </div>
            )}
          </section>

          {/* ── 结果区 ── */}
          <section className="flex-1 px-gm-6 py-gm-5">
            {result && (
              <div className="space-y-gm-3">
                <p className="text-gm-xs text-text-muted">
                  命中 {result.count} 条 · 工具 {result.tool_name}
                </p>
                {result.result.length === 0 ? (
                  <p className="text-gm-sm text-text-muted">
                    无结果——尝试降低相似度阈值，或换一个查询。
                  </p>
                ) : (
                  result.result.map((item, i) => (
                    <ResultItem key={i} index={i} item={item} />
                  ))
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
 * 单条工具调用结果——展示原始 JSON 结构 + 相似度徽标（若有）。
 */
function ResultItem({
  index,
  item,
}: {
  index: number;
  item: Record<string, unknown>;
}) {
  const similarity =
    typeof item.similarity === "number" ? item.similarity : null;

  return (
    <div className="rounded-gm-sm border border-border bg-surface-elevated p-gm-3">
      <div className="flex items-center gap-gm-2 mb-gm-1">
        <span className="text-gm-xs font-medium text-brand">#{index + 1}</span>
        {similarity !== null && (
          <span className="ml-auto shrink-0 text-gm-xs text-text-muted tabular-nums">
            {(similarity * 100).toFixed(0)}%
          </span>
        )}
      </div>
      <pre className="text-gm-xs text-text-secondary whitespace-pre-wrap break-words">
        {JSON.stringify(item, null, 2)}
      </pre>
    </div>
  );
}
