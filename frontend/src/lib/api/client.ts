import type {
  ChatRequest,
  ChatResponse,
  HealthResponse,
  ApiError,
  TokenSummary,
  StepSummary,
  TraceItem,
  TraceCountResponse,
  DeleteTracesRequest,
  DeleteTracesResponse,
  EpisodeOut,
  FactOut,
  RecallRequest,
  RecallResponse,
  DecayRequest,
  DecayResponse,
  SimulateOverflowRequest,
  OverflowSimResponse,
  CompareStrategiesRequest,
  CompareStrategiesResponse,
  ProfileInfo,
  ProfileListResponse,
  ProfileSwitchRequest,
  ProfileSwitchResponse,
  TagSummaryItem,
  TagDetailResponse,
  LogQueryParams,
  LogResponse,
  LogDetailResponse,
  CompressionStatsResponse,
  WipeResponse,
  TierDistributionResponse,
  SessionForgetRequest,
  SessionForgetResponse,
  PlannerClassifyRequest,
  PlannerClassifyResponse,
  ReflectionRequest,
  ReflectionResponse,
  PlanRun,
  PlanDetail,
  PlanOverrideRequest,
  PlanOverrideResponse,
  CacheStatsResponse,
  CacheEntriesResponse,
  EmbeddingCoordsResponse,
  DecayDistributionResponse,
  KnowledgeGraphResponse,
  ExperimentPresetsResponse,
  ExperimentRunRequest,
  ExperimentRunResponse,
  StrategyPersonasResponse,
  FactConfidenceUpdateRequest,
  FactConfidenceUpdateResponse,
  CostWaterfallResponse,
  AdminHealthResponse,
  DocListItem,
  DocContentResponse,
  DocSearchResult,
  DocumentInfo,
  DocumentUploadResponse,
  DocumentSearchRequest,
  DocumentSearchResponse,
  DocumentAskRequest,
  DocumentAskResponse,
  DocumentLibraryStatus,
  McpToolInfo,
  McpToolCallRequest,
  McpToolCallResponse,
} from "./types";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

/** Default request timeout (30s). Long-running endpoints (chat, experiment-run)
 *  may need longer; callers can override via { signal: AbortSignal.timeout(n) }. */
const DEFAULT_TIMEOUT_MS = 30_000;

/** Maximum number of automatic retries for transient failures. */
const MAX_RETRIES = 2;
/** Exponential backoff delays for retry attempts (1s, 2s). */
const RETRY_DELAYS = [1_000, 2_000];

/** Return true if the error is worth retrying (transient).
 *  Only network-level failures (TypeError from fetch) are retried —
 *  they happen before any HTTP response and are always safe to retry.
 *  HTTP errors (even 5xx) are NOT retried because the request may have
 *  partially succeeded on the server side. */
function isRetryable(err: unknown, attempt: number): boolean {
  if (attempt >= MAX_RETRIES) return false;
  // Never retry user-initiated aborts
  if (err instanceof DOMException && err.name === "AbortError") return false;
  // Network errors (fetch throws TypeError on connection failure)
  if (err instanceof TypeError) return true;
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public apiError: ApiError,
  ) {
    super(apiError.detail || apiError.error);
    this.name = "ApiClientError";
  }
}

/** 统一 fetch 管道入口：拼接 BASE_URL、合并 JSON 头、把非 2xx 响应归一成
 *  ApiClientError，返回原始 Response 供调用方按需解析（JSON / SSE 流）。
 *
 *  不负责超时与重试——这两者是「请求策略」，由调用方决定：
 *  - `request` 在 retry 循环内套用 30s 默认超时 + 网络错误重试；
 *  - `chatStream` 直接调用，不套超时/重试（SSE 需长连接，中流 TypeError
 *    重试会重复触发整条 LLM 管线）。 */
async function doFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const url = `${BASE_URL}${path}`;
  // multipart 上传（FormData body）不能手动指定 Content-Type——需由浏览器
  // 自动附带 multipart/form-data 边界，否则后端收不到正确的文件分界。
  // 其余请求仍默认 JSON。
  const isMultipart =
    typeof FormData !== "undefined" && options.body instanceof FormData;

  // 管理员登录后（sessionStorage 存有 key）所有请求统一携带 X-API-Key，
  // 使主人的 /chat 不被后端判为「访客」、管理/写端点免 401。访客无 key 不携带。
  const apiKey = getApiKey();

  let headers: HeadersInit | undefined = options.headers;
  if (apiKey || !isMultipart) {
    // 需要合并时把 HeadersInit 归一成普通对象，再按需注入 key / 默认 JSON 头。
    const record: Record<string, string> = {};
    if (options.headers) {
      if (options.headers instanceof Headers) {
        options.headers.forEach((value, name) => {
          record[name] = value;
        });
      } else if (Array.isArray(options.headers)) {
        for (const [name, value] of options.headers) record[name] = value;
      } else {
        Object.assign(record, options.headers);
      }
    }
    if (!isMultipart && !record["Content-Type"]) {
      record["Content-Type"] = "application/json";
    }
    if (apiKey) record["X-API-Key"] = apiKey;
    headers = record;
  }

  const res = await fetch(url, { ...options, headers });

  if (!res.ok) {
    let body: ApiError;
    try {
      body = await res.json();
    } catch {
      body = { error: "unknown", detail: res.statusText };
    }
    throw new ApiClientError(res.status, body);
  }

  return res;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    // Merge caller-provided signal with default timeout so every request
    // has a deadline.  If the caller passed its own signal, we race against
    // it; otherwise we use the 30 s default.
    const timeoutSignal = AbortSignal.timeout(DEFAULT_TIMEOUT_MS);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

    try {
      const res = await doFetch(path, { ...options, signal });
      return res.json() as Promise<T>;
    } catch (err) {
      lastError = err;
      if (!isRetryable(err, attempt)) throw err;
      // Wait before retrying (exponential backoff)
      await sleep(RETRY_DELAYS[attempt]);
    }
  }

  // All retries exhausted — re-throw the last error
  throw lastError;
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined,
  );
  if (entries.length === 0) return "";
  const qs = entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
  return `?${qs}`;
}

// ── API Key 存储（Phase 73 Batch 4）──────────────────────────────────
// 管理员在 /admin 登录输入 key（= 后端 GLASSCORTEX_API_KEY），存 sessionStorage；
// doFetch 统一读取并注入 X-API-Key header。sessionStorage 关 tab 即清，符合
// 单管理员安全工具定位。所有读写均 SSR/隐私模式安全（无 window 或抛错 → 空值/静默）。

/** sessionStorage 键 — 管理员 API Key */
export const API_KEY_STORAGE_KEY = "gm-api-key";

/** 读取管理员 API Key。无 window（SSR）或存储不可用时返回空串。 */
export function getApiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(API_KEY_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

/** 写入管理员 API Key（登录成功后调用）。 */
export function setApiKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(API_KEY_STORAGE_KEY, key);
  } catch {
    // 隐私模式/禁用存储 → 静默，请求退化为无 key（访客）
  }
}

/** 清除管理员 API Key（登出调用）。 */
export function clearApiKey(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(API_KEY_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** 校验管理员输入的 API Key——向受保护的 /admin/health 发一次探测请求。
 *
 *  返回 true = key 有效（或后端 fail-open 未启用认证，任意 key 均 200）；
 *  false = key 无效（401）或网络失败。网络失败视为无效：宁可拒绝登录，
 *  也不把后端不可达误判为认证通过。
 *
 *  此函数直接 fetch，不套 request 的 30s 超时与重试，也绕过 doFetch 的
 *  sessionStorage key 注入——登录校验必须用「刚输入的 key」，而非旧 key。
 */
async function verifyKey(key: string): Promise<boolean> {
  try {
    const res = await fetch(`${BASE_URL}/admin/health`, {
      headers: { "X-API-Key": key },
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export const api = {
  /** Service identity / ping */
  ping: () => request<{ service: string; version: string; status: string }>("/"),

  /** Health check — 5-component status */
  health: () => request<HealthResponse>("/health"),

  /** Phase 73 Batch 4 — 校验管理员输入的 API Key（/admin 登录探测受保护的
   *  /admin/health，200=有效、401=无效、网络失败=无效）。 */
  verifyKey,

  /** Send a chat message — full pipeline. Pass { signal } to enable abort.
   *  Timeout: 300s (aligned with nginx proxy_read_timeout, backend llm_timeout=120s). */
  chat: (body: ChatRequest, opts?: { signal?: AbortSignal }) =>
    request<ChatResponse>("/chat", {
      method: "POST",
      body: JSON.stringify(body),
      signal: opts?.signal ?? AbortSignal.timeout(300_000),
    }),

  /** Phase 66 B135 — SSE 流式聊天。
   *
   *  始终发送 `stream: true`。后端在缓存命中时自动降级为非流式（返回 JSON），
   *  此方法检测 Content-Type 自适应处理两种响应。
   *
   *  @param body — 聊天请求体（stream 字段由此方法自动设为 true）
   *  @param onToken — 每收到一个 token delta 时回调
   *  @param opts.signal — 用于 abort 取消流
   *  @returns 完整的 ChatResponse（来自 done 事件或缓存命中 JSON） */
  chatStream: async (
    body: ChatRequest,
    onToken: (delta: string) => void,
    opts?: { signal?: AbortSignal },
  ): Promise<ChatResponse> => {
    // 复用统一 fetch 管道（拼接 URL + JSON 头 + 非 2xx → ApiClientError）。
    // 流式请求不套 request 的 30s 默认超时与网络重试：SSE 需长连接，取消
    // 由调用方 signal 决定。
    const res = await doFetch("/chat", {
      method: "POST",
      body: JSON.stringify({ ...body, stream: true }),
      signal: opts?.signal,
    });

    const contentType = res.headers.get("Content-Type") || "";

    // ── 缓存命中：后端返回 JSON 而非 SSE ──
    if (contentType.includes("application/json")) {
      const json = (await res.json()) as ChatResponse;
      // 一次性推送全部文本，模拟流式体验
      if (json.response_text) {
        onToken(json.response_text);
      }
      return json;
    }

    // ── SSE 流式解析 ──
    if (!res.body) {
      throw new Error("浏览器不支持 ReadableStream 流式读取");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    return new Promise<ChatResponse>((resolve, reject) => {
      const read = () => {
        reader
          .read()
          .then(({ done, value }) => {
            if (done) {
              reject(new Error("SSE 流意外结束——未收到 done 事件"));
              return;
            }

            buffer += decoder.decode(value, { stream: true });

            // 按双换行切分完整 SSE 事件
            const parts = buffer.split("\n\n");
            buffer = parts.pop() || ""; // 保留不完整的事件尾部

            for (const part of parts) {
              if (!part.trim()) continue;

              let eventType = "";
              let dataStr = "";

              for (const line of part.split("\n")) {
                if (line.startsWith("event: ")) {
                  eventType = line.slice(7).trim();
                } else if (line.startsWith("data: ")) {
                  dataStr = line.slice(6);
                }
              }

              if (!dataStr) continue;

              try {
                const data = JSON.parse(dataStr);

                if (eventType === "token") {
                  if (typeof data.delta === "string" && data.delta) {
                    onToken(data.delta);
                  }
                } else if (eventType === "done") {
                  resolve(data as ChatResponse);
                  return;
                } else if (eventType === "error") {
                  reject(
                    new ApiClientError(503, {
                      error: data.error || "stream_error",
                      detail: data.detail || "流式生成失败",
                    }),
                  );
                  return;
                }
              } catch {
                // JSON 解析失败——跳过此事件，继续读取
              }
            }

            read(); // 继续读取下一块
          })
          .catch((err) => {
            // AbortError → 静默返回（用户主动取消）
            if (err instanceof DOMException && err.name === "AbortError") {
              return;
            }
            reject(err);
          });
      };

      read();
    });
  },

  // ── Metrics ──────────────────────────────────────────────────────────

  /** Token usage by call point */
  getTokens: () => request<TokenSummary>("/metrics/tokens"),

  /** Step latency summary */
  getSteps: () => request<StepSummary>("/metrics/steps"),

  // ── Traces ──────────────────────────────────────────────────────────

  /** List traces, optionally filtered by session */
  getTraces: (sessionId?: string, limit = 50) =>
    request<TraceItem[]>(`/traces${buildQuery({ session_id: sessionId, limit })}`),

  /** List traces filtered by step name */
  getTracesByStep: (stepName: string, limit = 200) =>
    request<TraceItem[]>(`/traces/by-step${buildQuery({ step_name: stepName, limit })}`),

  /** Count traces, optionally by session and/or step name */
  getTraceCount: (sessionId?: string, stepName?: string) =>
    request<TraceCountResponse>(`/traces/count${buildQuery({ session_id: sessionId, step_name: stepName })}`),

  /** List distinct step names appearing in traces */
  getTraceSteps: () => request<string[]>("/traces/steps"),

  /** Delete oldest traces beyond retention limit */
  deleteOldTraces: (body: DeleteTracesRequest) =>
    request<DeleteTracesResponse>("/traces/delete-old", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // ── Memory ──────────────────────────────────────────────────────────

  /** List episodes */
  getEpisodes: (limit = 50, since?: number) =>
    request<EpisodeOut[]>(`/memory/episodes${buildQuery({ limit, since })}`),

  /** List facts */
  getFacts: (limit = 50, subject?: string) =>
    request<FactOut[]>(`/memory/facts${buildQuery({ limit, subject })}`),

  /** Semantic recall */
  recallMemories: (body: RecallRequest) =>
    request<RecallResponse>("/memory/recall", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  /** Trigger forgetting decay on all episodes */
  triggerDecay: (body?: DecayRequest) =>
    request<DecayResponse>("/memory/decay", {
      method: "POST",
      body: JSON.stringify(body ?? {}),
    }),

  /** Get memory tier distribution (hot/warm/cold) */
  getTiers: () => request<TierDistributionResponse>("/memory/tiers"),

  // ── Context ─────────────────────────────────────────────────────────

  /** Single-strategy overflow simulation */
  simulateOverflow: (body: SimulateOverflowRequest) =>
    request<OverflowSimResponse>("/context/simulate-overflow", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  /** Compare all three overflow strategies side-by-side */
  compareStrategies: (body: CompareStrategiesRequest) =>
    request<CompareStrategiesResponse>("/context/compare-strategies", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // ── Profiles ────────────────────────────────────────────────────────

  /** List all profiles */
  listProfiles: () => request<ProfileListResponse>("/profiles"),

  /** Get current active profile metadata (episode/fact counts, etc.) */
  getCurrentProfile: () => request<ProfileInfo>("/profiles/current"),

  /** Create a new profile (initializes DB + FAISS index) */
  createProfile: (name: string) =>
    request<ProfileInfo>(`/profiles/${encodeURIComponent(name)}`, {
      method: "POST",
    }),

  /** Delete a profile directory and all its data */
  deleteProfile: (name: string) =>
    request<void>(`/profiles/${encodeURIComponent(name)}`, {
      method: "DELETE",
    }),

  /** Switch active profile (saves current state, reinitializes engines) */
  switchProfile: (body: ProfileSwitchRequest) =>
    request<ProfileSwitchResponse>("/profiles/switch", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // ── Tags ─────────────────────────────────────────────────────────────

  /** Get tag cloud summary for sidebar profile card */
  getTagSummary: (limit?: number) =>
    request<TagSummaryItem[]>(`/memory/tag-summary${limit ? `?limit=${limit}` : ""}`),

  /** Get full tag detail — source facts, episodes, confidence log */
  getTagDetail: (subject: string, relation: string) =>
    request<TagDetailResponse>(
      `/memory/tag-detail?subject=${encodeURIComponent(subject)}&relation=${encodeURIComponent(relation)}`
    ),

  /** 纠正或加星事实 — 调整置信度并写入审计日志 */
  updateFactConfidence: (factId: number, body: FactConfidenceUpdateRequest) =>
    request<FactConfidenceUpdateResponse>(
      `/memory/facts/${factId}/confidence`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  // ── Logs ────────────────────────────────────────────────────────────

  /** Read and query server logs */
  getLogs: (params?: LogQueryParams) =>
    request<LogResponse>(`/logs${buildQuery(params as Record<string, string | number | undefined> ?? {})}`),

  /** Get single log entry detail by line number */
  getLogById: (id: number) =>
    request<LogDetailResponse>(`/logs/${id}`),

  /** Compression token savings — session (ledger) + historical (pipeline_trace) */
  getCompressionStats: () =>
    request<CompressionStatsResponse>("/metrics/compression"),

  // ── Session ──────────────────────────────────────────────────────────

  /** One-click reset: wipe all data and reinitialize engines */
  resetSession: () =>
    request<WipeResponse>("/session/reset", { method: "POST" }),

  /** Phase 66 B21 — 按 session_id 定向遗忘对话记忆 */
  forgetSession: (body: SessionForgetRequest) =>
    request<SessionForgetResponse>("/session/forget", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // ── Planner ─────────────────────────────────────────────────────────

  /** Standalone intent classification (no chat pipeline) */
  classifyIntent: (body: PlannerClassifyRequest) =>
    request<PlannerClassifyResponse>("/planner/classify", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  /** Reflect on completed planning — quality assessment + improvement suggestions */
  reflect: (body: ReflectionRequest) =>
    request<ReflectionResponse>("/planner/reflect", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // ── Plan Storage (Phase 53 Batch 2) ──────────────────────────────────

  /** List recent plan runs (no subtasks) */
  getPlans: (sessionId?: string, limit = 20) =>
    request<PlanRun[]>(`/planner/plans${buildQuery({ session_id: sessionId, limit })}`),

  /** Get single plan run with inline subtasks */
  getPlan: (planId: number) =>
    request<PlanDetail>(`/planner/plans/${planId}`),

  /** Apply user overrides to plan subtasks (Phase 57 B3) */
  updatePlan: (planId: number, body: PlanOverrideRequest) =>
    request<PlanOverrideResponse>(`/planner/plans/${planId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  // ── Lab: Experiment & Analytics ─────────────────────────────────────

  /** Cache hit-rate stats for embedding + fact extraction caches */
  getCacheStats: () => request<CacheStatsResponse>("/lab/cache-stats"),

  /** Cache entry contents for a specific cache type */
  getCacheEntries: (cacheType: string, limit?: number) => {
    const params = new URLSearchParams({ cache_type: cacheType });
    if (limit !== undefined) params.set("limit", String(limit));
    return request<CacheEntriesResponse>(`/lab/cache-entries?${params}`);
  },

  /** PCA-reduced 3D embedding coordinates for visualization */
  getEmbeddingCoords: (maxVectors?: number) =>
    request<EmbeddingCoordsResponse>(
      `/lab/embedding-coords${buildQuery({ max_vectors: maxVectors })}`,
    ),

  /** Ebbinghaus decay distribution histogram */
  getDecayDistribution: () =>
    request<DecayDistributionResponse>("/lab/memory-decay-distribution"),

  /** Knowledge graph nodes + edges from fact triples */
  getKnowledgeGraph: () =>
    request<KnowledgeGraphResponse>("/lab/knowledge-graph"),

  /** All available A/B experiment presets */
  getExperimentPresets: () =>
    request<ExperimentPresetsResponse>("/lab/experiment-presets"),

  /** Run an A/B experiment with the given input */
  runExperiment: (body: ExperimentRunRequest) =>
    request<ExperimentRunResponse>("/lab/experiment-run", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  /** Context overflow strategy persona descriptions */
  getStrategyPersonas: () =>
    request<StrategyPersonasResponse>("/lab/strategy-personas"),

  /** Token cost waterfall — gross → savings → net breakdown
   *  @param params.by — "call_point" for per-call_point grouping (B95 E3)
   *  @param params.since / params.until — epoch seconds time filter (B96 E4 prep) */
  getCostWaterfall: (params?: {
    by?: string;
    since?: number;
    until?: number;
  }) => {
    const qs = params
      ? buildQuery({
          by: params.by,
          since: params.since,
          until: params.until,
        })
      : "";
    return request<CostWaterfallResponse>(`/lab/cost-waterfall${qs}`);
  },

  // ── Admin (Phase 68 B3) ─────────────────────────────────────────────

  /** Admin 工程健康指标 — check-docs JSON 结构化数据 */
  getAdminHealth: () => request<AdminHealthResponse>("/admin/health"),

  /** Admin 文档清单 — docs/ 下所有 .md 文件元数据 */
  getDocs: () => request<DocListItem[]>("/admin/docs"),

  /** Admin 获取单个文档 Markdown 原始内容 */
  getDocContent: (name: string) =>
    request<DocContentResponse>(`/admin/docs/${encodeURIComponent(name)}`),

  /** Admin 全局文档全文搜索 (GET /admin/search?q=) */
  searchDocs: (q: string) =>
    request<DocSearchResult[]>(`/admin/search?q=${encodeURIComponent(q)}`),

  // ── RAG Documents (Phase 70) ────────────────────────────────────────

  /** 列出全部文档（按创建时间倒序） */
  listDocuments: () => request<DocumentInfo[]>("/documents"),

  /** 文档库功能开关状态——/rag 页据此渲染禁用态（开关关闭时五端点 503）。 */
  getDocumentLibraryStatus: () =>
    request<DocumentLibraryStatus>("/documents/status"),

  /** 上传一个文档（UTF-8 文本）——multipart/form-data，走 doFetch 的 FormData 分支 */
  uploadDocument: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<DocumentUploadResponse>("/documents/upload", {
      method: "POST",
      body: form,
    });
  },

  /** 检索文档切块，返回带相似度的命中列表 */
  searchDocuments: (body: DocumentSearchRequest) =>
    request<DocumentSearchResponse>("/documents/search", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  /** 检索 + 增强生成——基于文档片段回答问题并引用来源 */
  askDocuments: (body: DocumentAskRequest) =>
    request<DocumentAskResponse>("/documents/ask", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  /** 删除文档 + 级联删 chunk，并从向量索引移除 */
  deleteDocument: (documentId: number) =>
    request<DocumentInfo>(`/documents/${documentId}`, { method: "DELETE" }),

  // ── MCP 工具调用 (Phase 71) ─────────────────────────────────────────

  /** 列出服务端暴露的 MCP 工具注册表（工具名 + 描述 + inputSchema） */
  listMcpTools: () => request<McpToolInfo[]>("/mcp/tools"),

  /** 手动触发一次工具调用——指定工具名 + 参数，返回命中数 + 原始结果列表 */
  callMcpTool: (body: McpToolCallRequest) =>
    request<McpToolCallResponse>("/mcp/call", {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
