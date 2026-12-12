import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

import McpShell from "@/components/mcp/McpShell";

const mockFetch = vi.fn();
global.fetch = mockFetch;

function jsonRes(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) };
}

/** 工具注册表条目工厂。 */
function buildTool(overrides?: Record<string, unknown>) {
  return {
    name: "memory_search",
    description: "语义检索用户的记忆库",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "语义检索查询文本" },
        top_k: { type: "integer", description: "最大召回条目数" },
      },
      required: ["query"],
    },
    ...overrides,
  };
}

/** 注册表 mock 响应（默认 memory_search + document_search 两个工具）。 */
function toolsRes() {
  return jsonRes([
    buildTool(),
    buildTool({
      name: "document_search",
      description: "检索用户上传的外部文档库",
    }),
  ]);
}

beforeEach(() => {
  mockFetch.mockReset();
});

afterEach(cleanup);

describe("McpShell", () => {
  it("loads and renders the tool registry", async () => {
    mockFetch.mockResolvedValueOnce(toolsRes());
    render(<McpShell />);

    expect(
      await screen.findByRole("heading", { name: "MCP 工具" }),
    ).toBeInTheDocument();
    // 右栏工具选择按钮 + 左栏注册表描述
    expect(
      await screen.findByRole("button", { name: "memory_search" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "document_search" }),
    ).toBeInTheDocument();
    expect(screen.getByText("语义检索用户的记忆库")).toBeInTheDocument();
    expect(screen.getByText("检索用户上传的外部文档库")).toBeInTheDocument();
  });

  it("renders the registry error state with retry", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: () =>
        Promise.resolve({
          error: "http_error",
          detail: "server error",
          error_code: "HTTP_ERROR",
        }),
    });
    render(<McpShell />);

    expect(await screen.findByText(/服务暂时不可用/)).toBeInTheDocument();
  });

  it("calls memory_search and renders the raw result", async () => {
    mockFetch.mockResolvedValueOnce(toolsRes());
    mockFetch.mockResolvedValueOnce(
      jsonRes({
        tool_name: "memory_search",
        count: 1,
        result: [{ text: "hello world", similarity: 0.9 }],
      }),
    );
    render(<McpShell />);
    await screen.findByRole("button", { name: "memory_search" });

    fireEvent.change(screen.getByLabelText("工具查询"), {
      target: { value: "hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: /调用/ }));

    expect(await screen.findByText(/命中 1 条/)).toBeInTheDocument();
    expect(screen.getByText(/hello world/)).toBeInTheDocument();
  });

  it("switches to document_search and calls with default threshold", async () => {
    mockFetch.mockResolvedValueOnce(toolsRes());
    mockFetch.mockResolvedValueOnce(
      jsonRes({
        tool_name: "document_search",
        count: 1,
        result: [
          {
            document_name: "notes.txt",
            chunk_index: 0,
            content: "a chunk",
            similarity: 0.8,
          },
        ],
      }),
    );
    render(<McpShell />);
    await screen.findByRole("button", { name: "document_search" });

    fireEvent.click(screen.getByRole("button", { name: "document_search" }));
    fireEvent.change(screen.getByLabelText("工具查询"), {
      target: { value: "notes" },
    });
    fireEvent.click(screen.getByRole("button", { name: /调用/ }));

    expect(await screen.findByText(/命中 1 条/)).toBeInTheDocument();
    expect(screen.getByText(/a chunk/)).toBeInTheDocument();
  });

  it("shows a friendly message when document_search returns 503", async () => {
    mockFetch.mockResolvedValueOnce(toolsRes());
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: () =>
        Promise.resolve({
          error: "http_error",
          detail: "文档库功能未启用（DOCUMENTS__ENABLED=0）",
          error_code: "HTTP_ERROR",
        }),
    });
    render(<McpShell />);
    await screen.findByRole("button", { name: "document_search" });

    fireEvent.click(screen.getByRole("button", { name: "document_search" }));
    fireEvent.change(screen.getByLabelText("工具查询"), {
      target: { value: "notes" },
    });
    fireEvent.click(screen.getByRole("button", { name: /调用/ }));

    expect(await screen.findByText(/文档库功能未启用/)).toBeInTheDocument();
  });

  it("preserves threshold=0 instead of falling back to the default", async () => {
    mockFetch.mockResolvedValueOnce(toolsRes());
    mockFetch.mockResolvedValueOnce(
      jsonRes({ tool_name: "memory_search", count: 0, result: [] }),
    );
    render(<McpShell />);
    await screen.findByRole("button", { name: "memory_search" });

    fireEvent.change(screen.getByLabelText("相似度阈值"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("工具查询"), {
      target: { value: "hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: /调用/ }));

    await screen.findByText(/命中 0 条/);

    // 断言 callMcpTool 的 arguments.threshold 保持 0，而非被 || 0.2 兜底篡改
    const options = mockFetch.mock.calls[1][1] as { body: string };
    const callBody = JSON.parse(options.body) as {
      arguments: { threshold: number };
    };
    expect(callBody.arguments.threshold).toBe(0);
  });

  it("clamps top_k=0 to 1 instead of falling back to default 5", async () => {
    mockFetch.mockResolvedValueOnce(toolsRes());
    mockFetch.mockResolvedValueOnce(
      jsonRes({ tool_name: "memory_search", count: 0, result: [] }),
    );
    render(<McpShell />);
    await screen.findByRole("button", { name: "memory_search" });

    fireEvent.change(screen.getByLabelText("返回条数"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("工具查询"), {
      target: { value: "hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: /调用/ }));

    await screen.findByText(/命中 0 条/);

    // 断言 arguments.top_k 被 clamp 到 1，而非被 parseInt("0") || 5 篡改成 5
    const options = mockFetch.mock.calls[1][1] as { body: string };
    const callBody = JSON.parse(options.body) as {
      arguments: { top_k: number };
    };
    expect(callBody.arguments.top_k).toBe(1);
  });
});
