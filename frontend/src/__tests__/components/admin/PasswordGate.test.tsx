import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import PasswordGate from "@/components/admin/PasswordGate";

// ── Mock api.verifyKey ───────────────────────────────────────────────
const mockVerifyKey = vi.fn();
vi.mock("@/lib/api/client", () => ({
  api: { verifyKey: (...args: unknown[]) => mockVerifyKey(...args) },
}));

// ── Helpers ──────────────────────────────────────────────────────────

function renderGate() {
  const onSuccess = vi.fn();
  const result = render(<PasswordGate onSuccess={onSuccess} />);
  const getInput = () => screen.getByPlaceholderText("输入 API Key") as HTMLInputElement;
  const getSubmitBtn = () => screen.getByTestId("admin-submit") as HTMLButtonElement;
  const getToggleBtn = () => screen.getByRole("button", { name: /显示 API Key|隐藏 API Key/ });
  return { onSuccess, getInput, getSubmitBtn, getToggleBtn, ...result };
}

// ── Tests ────────────────────────────────────────────────────────────

describe("PasswordGate", () => {
  beforeEach(() => {
    mockVerifyKey.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  describe("rendering", () => {
    it("renders the title and description", () => {
      renderGate();
      expect(screen.getByText("AI 工程协作管理面板")).toBeInTheDocument();
      expect(screen.getByText("请输入 API Key 以继续")).toBeInTheDocument();
    });

    it("renders password input with autofocus", () => {
      const { getInput } = renderGate();
      const input = getInput();
      expect(input).toBeInTheDocument();
      expect(input).toHaveFocus();
      expect(input.type).toBe("password");
    });

    it("renders the submit button disabled when input is empty", () => {
      const { getSubmitBtn } = renderGate();
      expect(getSubmitBtn().disabled).toBe(true);
    });

    it("enables submit button when input has content", () => {
      const { getInput, getSubmitBtn } = renderGate();
      fireEvent.change(getInput(), { target: { value: "test" } });
      expect(getSubmitBtn().disabled).toBe(false);
    });

    it("renders lock icon", () => {
      renderGate();
      const container = document.querySelector(".bg-brand-50");
      expect(container).toBeInTheDocument();
    });
  });

  describe("key toggle visibility", () => {
    it("toggles input type between password and text", () => {
      const { getInput, getToggleBtn } = renderGate();
      expect(getInput().type).toBe("password");

      fireEvent.click(getToggleBtn());
      expect(getInput().type).toBe("text");

      fireEvent.click(getToggleBtn());
      expect(getInput().type).toBe("password");
    });

    it("updates aria-label on toggle", () => {
      const { getToggleBtn } = renderGate();
      expect(getToggleBtn().getAttribute("aria-label")).toBe("显示 API Key");

      fireEvent.click(getToggleBtn());
      expect(getToggleBtn().getAttribute("aria-label")).toBe("隐藏 API Key");
    });
  });

  describe("authentication", () => {
    it("calls verifyKey with trimmed input and onSuccess with the key on success", async () => {
      mockVerifyKey.mockResolvedValueOnce(true);
      const { onSuccess, getInput, getSubmitBtn } = renderGate();

      fireEvent.change(getInput(), { target: { value: "  secret-key  " } });
      fireEvent.click(getSubmitBtn());

      await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
      expect(mockVerifyKey).toHaveBeenCalledWith("secret-key");
      expect(onSuccess).toHaveBeenCalledWith("secret-key");
    });

    it("shows error when verifyKey returns false (invalid key)", async () => {
      mockVerifyKey.mockResolvedValueOnce(false);
      const { onSuccess, getInput, getSubmitBtn } = renderGate();

      fireEvent.change(getInput(), { target: { value: "wrong-key" } });
      fireEvent.click(getSubmitBtn());

      await waitFor(() =>
        expect(screen.getByText("API Key 错误，请重试")).toBeInTheDocument()
      );
      expect(onSuccess).not.toHaveBeenCalled();
      expect(getInput().className).toMatch(/border-red-500/);
    });

    it("shows error when verifyKey rejects (network failure)", async () => {
      mockVerifyKey.mockRejectedValueOnce(new Error("network down"));
      const { onSuccess, getInput, getSubmitBtn } = renderGate();

      fireEvent.change(getInput(), { target: { value: "any-key" } });
      fireEvent.click(getSubmitBtn());

      await waitFor(() =>
        expect(screen.getByText("API Key 错误，请重试")).toBeInTheDocument()
      );
      expect(onSuccess).not.toHaveBeenCalled();
    });

    it("does not call verifyKey for empty/whitespace-only input", async () => {
      const { getInput, getSubmitBtn } = renderGate();
      fireEvent.change(getInput(), { target: { value: "   " } });
      fireEvent.click(getSubmitBtn());

      // 空白输入被 trim 后为空 → 不发起校验
      await waitFor(() => expect(mockVerifyKey).not.toHaveBeenCalled());
    });

    it("clears error when user starts typing again", async () => {
      mockVerifyKey.mockResolvedValueOnce(false);
      const { getInput, getSubmitBtn } = renderGate();

      fireEvent.change(getInput(), { target: { value: "wrong" } });
      fireEvent.click(getSubmitBtn());
      await waitFor(() =>
        expect(screen.getByText("API Key 错误，请重试")).toBeInTheDocument()
      );

      fireEvent.change(getInput(), { target: { value: "new attempt" } });
      expect(screen.queryByText("API Key 错误，请重试")).not.toBeInTheDocument();
      expect(getInput().className).not.toMatch(/border-red-500/);
    });

    it("adds shake animation class on error", async () => {
      mockVerifyKey.mockResolvedValueOnce(false);
      const { getInput, getSubmitBtn } = renderGate();

      fireEvent.change(getInput(), { target: { value: "wrong" } });
      fireEvent.click(getSubmitBtn());

      await waitFor(() =>
        expect(screen.getByText("API Key 错误，请重试")).toBeInTheDocument()
      );
      const card = document.querySelector(".rounded-gm-xl");
      expect(card?.className).toMatch(/animate-\[shake_0\.4s_ease-in-out\]/);
    });
  });

  describe("loading state", () => {
    it("disables submit and shows verifying text while validating", async () => {
      let resolveVerify!: (v: boolean) => void;
      mockVerifyKey.mockImplementation(
        () => new Promise<boolean>((resolve) => { resolveVerify = resolve; })
      );
      const { getInput, getSubmitBtn } = renderGate();

      fireEvent.change(getInput(), { target: { value: "key" } });
      fireEvent.click(getSubmitBtn());

      await waitFor(() => expect(getSubmitBtn().textContent).toBe("验证中…"));
      expect(getSubmitBtn().disabled).toBe(true);

      resolveVerify(true);
      await waitFor(() => expect(getSubmitBtn().textContent).toBe("进入工程"));
    });
  });

  describe("submit via Enter key", () => {
    it("triggers authentication on form submit via enter", async () => {
      mockVerifyKey.mockResolvedValueOnce(true);
      const { onSuccess, getInput } = renderGate();

      fireEvent.change(getInput(), { target: { value: "secret-key" } });
      fireEvent.submit(getInput().closest("form")!);

      await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    });
  });
});
