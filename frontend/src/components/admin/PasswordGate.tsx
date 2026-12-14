"use client";

/**
 * PasswordGate — Admin 面板 API Key 门禁。
 *
 * Phase 73 Batch 4：不再用客户端硬编码密码（原 NEXT_PUBLIC_ADMIN_PASSWORD /
 * 默认 Coder@9527 会打进 bundle 公网可读）。管理员登录输入的 key 即后端
 * `GLASSCORTEX_API_KEY`，通过 `api.verifyKey` 向受保护的 /admin/health 探测
 * 有效性（200=有效、401=无效），通过后把 key 传给 onSuccess 由 AdminShell
 * 写入 sessionStorage 并统一注入后续请求的 X-API-Key header。
 *
 * 本地未设 GLASSCORTEX_API_KEY 时后端 fail-open（任意 key 均 200），admin
 * 面板在可信开发机开放，与后端认证语义一致。
 *
 * @module components/admin/PasswordGate
 */

import { useState, useCallback } from "react";
import { RiLockLine, RiEyeLine, RiEyeOffLine } from "@remixicon/react";
import { api } from "@/lib/api/client";

export default function PasswordGate({
  onSuccess,
}: {
  onSuccess: (key: string) => void;
}) {
  const [input, setInput] = useState("");
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [shaking, setShaking] = useState(false);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const key = input.trim();
      if (!key || loading) return;

      setLoading(true);
      let valid = false;
      try {
        valid = await api.verifyKey(key);
      } catch {
        valid = false; // 校验异常一律视为无效
      }
      setLoading(false);

      if (valid) {
        onSuccess(key);
      } else {
        setError(true);
        setShaking(true);
        setTimeout(() => setShaking(false), 500);
      }
    },
    [input, loading, onSuccess],
  );

  return (
    <div className="flex items-center justify-center min-h-screen bg-surface-lowered">
      <div className={`w-full max-w-sm mx-gm-4 rounded-gm-xl bg-surface-elevated border border-border shadow-gm-lg p-gm-8 ${shaking ? "animate-[shake_0.4s_ease-in-out]" : ""}`}>
        {/* Logo + 标题 */}
        <div className="text-center mb-gm-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-gm-xl bg-brand-50 mb-gm-3">
            <RiLockLine className="text-gm-xl text-brand" />
          </div>
          <h1 className="text-gm-lg font-semibold text-text">AI 工程协作管理面板</h1>
          <p className="text-gm-xs text-text-muted mt-gm-1">请输入 API Key 以继续</p>
        </div>

        {/* Key 表单 */}
        <form onSubmit={handleSubmit} className="space-y-gm-3">
          <div className="relative">
            <input
              type={showPw ? "text" : "password"}
              value={input}
              onChange={(e) => { setInput(e.target.value); setError(false); }}
              placeholder="输入 API Key"
              autoFocus
              className={`w-full rounded-gm-md border bg-surface-lowered px-gm-4 py-gm-2 pr-gm-10 text-gm-sm text-text placeholder:text-text-muted/50 outline-none transition-colors focus:ring-2 focus:ring-brand/40 ${
                error ? "border-red-500 bg-red-50/30" : "border-border focus:border-brand"
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-gm-2 top-1/2 -translate-y-1/2 p-gm-1 text-text-muted hover:text-text-secondary transition-colors"
              aria-label={showPw ? "隐藏 API Key" : "显示 API Key"}
            >
              {showPw ? <RiEyeOffLine className="text-gm-icon" /> : <RiEyeLine className="text-gm-icon" />}
            </button>
          </div>
          {error && (
            <p className="text-gm-xs text-red-500 animate-[fadeIn_0.2s_ease-in-out]">API Key 错误，请重试</p>
          )}
          <button
            type="submit"
            data-testid="admin-submit"
            disabled={!input.trim() || loading}
            className="w-full rounded-gm-md bg-brand text-white text-gm-sm font-medium py-gm-2 transition-all hover:bg-brand-600 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? "验证中…" : "进入工程"}
          </button>
        </form>
      </div>

      {/* 抖动关键帧 */}
      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-8px); }
          40% { transform: translateX(8px); }
          60% { transform: translateX(-6px); }
          80% { transform: translateX(4px); }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(-4px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
