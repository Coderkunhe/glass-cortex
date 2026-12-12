import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

import RagShell from "@/components/rag/RagShell";

const mockFetch = vi.fn();
global.fetch = mockFetch;

function jsonRes(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) };
}

/** 文档库开关状态响应（默认启用）。 */
function statusRes(enabled = true) {
  return jsonRes({ enabled });
}

function buildDoc(overrides?: Record<string, unknown>) {
  return {
    id: 1,
    filename: "notes.txt",
    content_type: "text/plain",
    chunk_count: 3,
    created_at: 1719000000,
    ...overrides,
  };
}

beforeEach(() => {
  mockFetch.mockReset();
});

afterEach(cleanup);

describe("RagShell", () => {
  it("loads and renders the document list", async () => {
    mockFetch.mockResolvedValueOnce(statusRes());
    mockFetch.mockResolvedValueOnce(jsonRes([buildDoc()]));
    render(<RagShell />);

    expect(await screen.findByText("notes.txt")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "文档库" })).toBeInTheDocument();
  });

  it("shows empty state when there are no documents", async () => {
    mockFetch.mockResolvedValueOnce(statusRes());
    mockFetch.mockResolvedValueOnce(jsonRes([]));
    render(<RagShell />);

    expect(await screen.findByText("暂无文档")).toBeInTheDocument();
  });

  it("renders disabled banner and hides controls when documents are disabled", async () => {
    mockFetch.mockResolvedValueOnce(statusRes(false));
    render(<RagShell />);

    expect(await screen.findByText("文档库功能未启用")).toBeInTheDocument();
    // 操作控件全部隐藏，不渲染上传/检索/问答入口
    expect(screen.queryByRole("button", { name: "上传" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("检索查询")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("问答问题")).not.toBeInTheDocument();
  });

  it("searches and renders matching chunks", async () => {
    mockFetch.mockResolvedValueOnce(statusRes());
    mockFetch.mockResolvedValueOnce(jsonRes([])); // initial list
    mockFetch.mockResolvedValueOnce(
      jsonRes({
        query: "hello",
        count: 1,
        chunks: [
          {
            document_id: 1,
            document_name: "notes.txt",
            chunk_index: 0,
            content: "hello world",
            similarity: 0.9,
            token_count: 10,
          },
        ],
      }),
    );
    render(<RagShell />);
    await screen.findByText("暂无文档"); // wait for mount

    fireEvent.change(screen.getByLabelText("检索查询"), {
      target: { value: "hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: /检索/ }));

    expect(await screen.findByText("notes.txt#0")).toBeInTheDocument();
    expect(screen.getByText("hello world")).toBeInTheDocument();
  });

  it("asks and renders the answer", async () => {
    mockFetch.mockResolvedValueOnce(statusRes());
    mockFetch.mockResolvedValueOnce(jsonRes([]));
    mockFetch.mockResolvedValueOnce(
      jsonRes({ query: "question", answer: "这是回答", chunks: [] }),
    );
    render(<RagShell />);
    await screen.findByText("暂无文档");

    fireEvent.change(screen.getByLabelText("问答问题"), {
      target: { value: "question" },
    });
    fireEvent.click(screen.getByRole("button", { name: /提问/ }));

    expect(await screen.findByText("这是回答")).toBeInTheDocument();
  });

  it("shows a friendly no-match message when ask returns 404", async () => {
    mockFetch.mockResolvedValueOnce(statusRes());
    mockFetch.mockResolvedValueOnce(jsonRes([])); // initial list
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: () =>
        Promise.resolve({
          error: "http_error",
          detail: "文档库中没有相关片段",
          error_code: "HTTP_ERROR",
        }),
    });
    render(<RagShell />);
    await screen.findByText("暂无文档");

    fireEvent.change(screen.getByLabelText("问答问题"), {
      target: { value: "unrelated question" },
    });
    fireEvent.click(screen.getByRole("button", { name: /提问/ }));

    expect(
      await screen.findByText(/文档库中没有相关片段/),
    ).toBeInTheDocument();
  });

  it("deletes a document and reloads the list", async () => {
    mockFetch.mockResolvedValueOnce(statusRes());
    mockFetch.mockResolvedValueOnce(jsonRes([buildDoc()]));
    mockFetch.mockResolvedValueOnce(jsonRes(buildDoc())); // DELETE response
    mockFetch.mockResolvedValueOnce(jsonRes([])); // reload → empty
    render(<RagShell />);
    await screen.findByText("notes.txt");

    fireEvent.click(screen.getByRole("button", { name: "删除 notes.txt" }));

    expect(await screen.findByText("暂无文档")).toBeInTheDocument();
  });

  it("preserves threshold=0 in search instead of falling back to 0.2", async () => {
    mockFetch.mockResolvedValueOnce(statusRes());
    mockFetch.mockResolvedValueOnce(jsonRes([])); // initial list
    mockFetch.mockResolvedValueOnce(
      jsonRes({ query: "hello", count: 0, chunks: [] }),
    );
    render(<RagShell />);
    await screen.findByText("暂无文档");

    fireEvent.change(screen.getByLabelText("相似度阈值"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("检索查询"), {
      target: { value: "hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: /检索/ }));

    await screen.findByText(/没有命中相关片段/);

    // 断言请求体 threshold 保持 0，而非被 parseFloat("0") || 0.2 篡改成 0.2
    const options = mockFetch.mock.calls[2][1] as { body: string };
    const body = JSON.parse(options.body) as { threshold: number };
    expect(body.threshold).toBe(0);
  });

  it("clamps search top_k=0 to 1 instead of falling back to default 5", async () => {
    mockFetch.mockResolvedValueOnce(statusRes());
    mockFetch.mockResolvedValueOnce(jsonRes([]));
    mockFetch.mockResolvedValueOnce(
      jsonRes({ query: "hello", count: 0, chunks: [] }),
    );
    render(<RagShell />);
    await screen.findByText("暂无文档");

    fireEvent.change(screen.getByLabelText("检索片段数"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("检索查询"), {
      target: { value: "hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: /检索/ }));

    await screen.findByText(/没有命中相关片段/);

    const options = mockFetch.mock.calls[2][1] as { body: string };
    const body = JSON.parse(options.body) as { top_k: number };
    expect(body.top_k).toBe(1);
  });

  it("clamps ask top_k=0 to 1 instead of falling back to default 5", async () => {
    mockFetch.mockResolvedValueOnce(statusRes());
    mockFetch.mockResolvedValueOnce(jsonRes([]));
    mockFetch.mockResolvedValueOnce(
      jsonRes({ query: "question", answer: "这是回答", chunks: [] }),
    );
    render(<RagShell />);
    await screen.findByText("暂无文档");

    fireEvent.change(screen.getByLabelText("引用片段数"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("问答问题"), {
      target: { value: "question" },
    });
    fireEvent.click(screen.getByRole("button", { name: /提问/ }));

    await screen.findByText("这是回答");

    const options = mockFetch.mock.calls[2][1] as { body: string };
    const body = JSON.parse(options.body) as { top_k: number };
    expect(body.top_k).toBe(1);
  });
});
