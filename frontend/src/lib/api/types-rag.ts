/** RAG 外部文档库领域类型 — Phase 70。
 *
 * 对应 api/schemas.py 的 7 个 Document* 模型。
 */

// ── 文档元数据 ──────────────────────────────────────────────────────

/** 文档列表项——一个用户上传的文档元数据。 */
export interface DocumentInfo {
  id: number;
  filename: string;
  content_type: string;
  chunk_count: number;
  created_at: number | null;
}

/** 检索命中的文档切块——带相似度与来源。 */
export interface DocumentChunk {
  document_id: number;
  document_name: string;
  chunk_index: number;
  content: string;
  similarity: number;
  token_count: number;
}

// ── 上传 ─────────────────────────────────────────────────────────────

/** POST /documents/upload 响应——文档入库结果。 */
export interface DocumentUploadResponse {
  document_id: number;
  filename: string;
  chunk_count: number;
}

// ── 检索 ─────────────────────────────────────────────────────────────

/** POST /documents/search 请求体。 */
export interface DocumentSearchRequest {
  query: string;
  top_k: number;
  threshold: number;
}

/** POST /documents/search 响应——检索命中的切块列表。 */
export interface DocumentSearchResponse {
  query: string;
  chunks: DocumentChunk[];
  count: number;
}

// ── 问答 ─────────────────────────────────────────────────────────────

/** POST /documents/ask 请求体——检索 + 增强生成。 */
export interface DocumentAskRequest {
  query: string;
  top_k: number;
}

/** POST /documents/ask 响应——带引用的回答 + 用到的切块。 */
export interface DocumentAskResponse {
  query: string;
  answer: string;
  chunks: DocumentChunk[];
}

// ── 开关状态 ─────────────────────────────────────────────────────────

/** GET /documents/status 响应——文档库功能开关状态。 */
export interface DocumentLibraryStatus {
  enabled: boolean;
}
