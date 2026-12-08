/**
 * 全文搜索工具 — Fuse.js 包装。
 *
 * 对全量 Answer 数据（question/l0/l1/l2/l3）建立模糊搜索索引，
 * 支持按字段加权、匹配摘要提取、关键词高亮分段。
 *
 * 使用方式：
 * ```ts
 * const index = createSearchIndex(allAnswers);
 * const results = index.search("上下文");
 * // results[0].item → Answer 对象
 * // results[0].matches → 匹配详情（用于提取摘要和高亮）
 * ```
 */

import Fuse, { type FuseResult } from "fuse.js";
import type { Answer } from "./types";

/** 从 Fuse.js 结果中提取的单字段匹配摘要 */
export interface MatchSnippet {
  /** 匹配的字段名（question/l0/l1/l2/l3） */
  field: string;
  /** 匹配字段的完整文本 */
  fullText: string;
  /** 匹配字符范围 [[start,end], …]，相对于 fullText */
  ranges: [number, number][];
}

/** 高亮分段结果 — 三段式：高亮前、高亮段、高亮后 */
export interface SnippetParts {
  before: string;
  match: string;
  after: string;
}

/** 字段中文标签映射（用于搜索结果副标题） */
export const FIELD_LABELS: Record<string, string> = {
  question: "标题",
  l0: "L0 结论",
  l1: "L1 核心",
  l2: "L2 深入",
  l3: "L3 前沿",
};

/** 字段显示权重（用于在搜索结果中优先展示哪个匹配） */
const FIELD_WEIGHT: Record<string, number> = {
  question: 0,
  l0: 1,
  l1: 2,
  l2: 3,
  l3: 4,
};

/**
 * 为 Answer 数组创建 Fuse.js 模糊搜索索引。
 *
 * 搜索范围：question/l0/l1/l2/l3，按字段语义加权。
 * 创建一次后可复用多次 search() 调用。
 */
export function createSearchIndex(answers: Answer[]): Fuse<Answer> {
  return new Fuse(answers, {
    keys: [
      { name: "question", weight: 0.4 },
      { name: "l0", weight: 0.3 },
      { name: "l1", weight: 0.2 },
      { name: "l2", weight: 0.05 },
      { name: "l3", weight: 0.05 },
    ],
    /** 匹配阈值：0.0 精确 → 1.0 任意，0.3 允许细微差异 */
    threshold: 0.3,
    /** 返回匹配位置信息用于高亮 */
    includeMatches: true,
    /** 返回匹配分数用于排序 */
    includeScore: true,
    /** 最少匹配字符数，中文场景 1 字符即可 */
    minMatchCharLength: 1,
    /** 按匹配度排序 */
    shouldSort: true,
    /** 模糊匹配搜索半径 */
    distance: 100,
  });
}

/**
 * 从 Fuse.js 搜索结果中提取最佳的字段匹配摘要。
 *
 * 策略：
 * 1. 优先展示非 question 字段的匹配（question 已在标题行显示）
 * 2. 按 FIELD_WEIGHT 选择优先级最高的匹配字段
 * 3. 标题匹配不返回 snippet（已在列表中可见）
 *
 * @returns 匹配摘要对象，或 null（仅标题匹配 / 无匹配）
 */
export function extractBestSnippet(
  result: FuseResult<Answer>,
): MatchSnippet | null {
  if (!result.matches || result.matches.length === 0) return null;

  // 按字段优先级排序，取最值得展示的字段
  const sorted = [...result.matches].sort((a, b) => {
    const aKey = (a.key as string) || "";
    const bKey = (b.key as string) || "";
    // 优先非 question 字段
    if (aKey === "question" && bKey !== "question") return 1;
    if (aKey !== "question" && bKey === "question") return -1;
    // 同优先级按权重
    return (FIELD_WEIGHT[aKey] ?? 99) - (FIELD_WEIGHT[bKey] ?? 99);
  });

  const best = sorted[0];
  const key = (best.key as string) || "question";
  const value = (best.value as string) || "";
  const indices = (best.indices as [number, number][]) || [];

  if (indices.length === 0) return null;

  return {
    field: key,
    fullText: value,
    ranges: indices,
  };
}

/**
 * 从搜索摘要片段中剥离常见 Markdown 标记，供纯文本预览使用。
 *
 * QuestionList 文本搜索预览只做单行纯文本截断，命中落在 `l0`–`l3`
 * 富文本字段时，`###` / `**` / 表格管道符会字面泄漏到预览中（I-157）。
 * 此函数做行内清洗：标题井号、粗体/斜体星号、行内代码反引号、链接
 * 语法、表格管道符。
 *
 * 注意：SearchModal 的 `r.snippet` 走后端 `admin.py` 文档搜索、以
 * monospace 展示 `.md` 原始行摘录，属独立 JS 路径，不经过此函数，也
 * 不纳入 I-157 范围。
 *
 * 刻意**保留下划线** `_`——技术内容里 `max_tokens` 这类标识符极常见，
 * 全局删 `_` 会破坏词形；也**不做 trim**——片段是整段摘要切出来的
 * 左右两块，保留边界空格才能在拼接 `before + match + after` 时避免
 * 相邻词粘连（如 `foo ` + `bar` 不能变成 `foobar`）。
 *
 * @param text 待清洗的片段文本
 * @returns 剥离行内 Markdown 标记后的纯文本
 */
export function stripMarkdown(text: string): string {
  if (!text) return "";
  return (
    text
      // 链接 / 图片：[text](url) / ![alt](url) → text / alt
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      // ATX 标题井号（要求 ≥2 个，避免误伤 C# 等单井号内容）
      .replace(/#{2,6}\s+/g, "")
      // 粗体 / 斜体星号（** / *** / *）
      .replace(/\*{1,3}/g, "")
      // 行内代码反引号
      .replace(/`+/g, "")
      // 表格管道符 → 单空格
      .replace(/\s*\|\s*/g, " ")
      // 折叠连续空白为单空格（保留边界空格，不 trim）
      .replace(/\s+/g, " ")
  );
}

/**
 * 将匹配摘要切分为三段：高亮前 + 高亮段 + 高亮后。
 *
 * 每段在切片后经 {@link stripMarkdown} 清洗行内 Markdown 标记——切片
 * 严格按原始 `text` 的字符区间进行（保留 Fuse 匹配区间对齐），清洗
 * 只作用于已切出的片段，因此高亮边界不会被 Markdown 剥离打乱。
 *
 * @param text 匹配字段的完整文本
 * @param ranges Fuse.js 返回的匹配区间
 * @param contextChars 高亮左右取多少字符作为上下文
 */
export function getSnippetParts(
  text: string,
  ranges: [number, number][],
  contextChars = 30,
): SnippetParts {
  if (text.length === 0) {
    return { before: "", match: "", after: "" };
  }

  if (ranges.length === 0) {
    const t = text.slice(0, contextChars);
    return { before: stripMarkdown(t), match: "", after: "" };
  }

  const [start, end] = ranges[0];
  const ctxStart = Math.max(0, start - contextChars);
  const ctxEnd = Math.min(text.length, end + 1 + contextChars);

  const prefix = ctxStart > 0 ? "…" : "";
  const suffix = ctxEnd < text.length ? "…" : "";

  return {
    before: stripMarkdown(prefix + text.slice(ctxStart, start)),
    match: stripMarkdown(text.slice(start, end + 1)),
    after: stripMarkdown(text.slice(end + 1, ctxEnd) + suffix),
  };
}

/**
 * 将匹配摘要渲染为 React 节点数组（带 <mark> 高亮）。
 *
 * @param parts getSnippetParts 返回值
 * @returns 可渲染节点数组
 */
export function renderSnippetParts(
  parts: SnippetParts,
): Array<{ text: string; highlighted: boolean }> {
  const result: Array<{ text: string; highlighted: boolean }> = [];
  if (parts.before) result.push({ text: parts.before, highlighted: false });
  if (parts.match) result.push({ text: parts.match, highlighted: true });
  if (parts.after) result.push({ text: parts.after, highlighted: false });
  return result;
}
