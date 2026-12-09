# 交接断点板（Handoff Board）

> 最后更新: 2026-12-09 (B158 后)
> **规则**：每批 commit 前更新本文件「当前断点」段。新会话首条读本文件即知断点，**无需再记接头暗号**。
> 快速查看：`make handoff` 打印当前断点段。`make check-docs` 基线会自动浮出 `🔖 当前断点` 行（SessionStart hook 每次重启都跑 → 重启即见，无需记暗号），并在断点板落后于需求日志时告警。

---

## 🔖 当前断点（下一步直接做这个）

**继续 B159 L13 — mermaid 图懒加载提速**

- **抓手**：`frontend/src/components/ui/MermaidDiagram.tsx:4` 是 `import mermaid from "mermaid"` 静态 import，把 mermaid 打进 `/learn` 首屏 bundle。
- **改法**：改动态 import（`useEffect` 内 `await import("mermaid")` 或 `next/dynamic`），首屏不阻塞，视觉/交互不变。
- **规模**：🟡 中（1-2 文件 + 测试，无接口变更）。涉及 UI 组件 → 需 L4 浏览器门禁。
- **注意**：前端提交前先起后端（见下方「下批前必做」）。

## 📌 上一步完成

- **B158**（`26d1172`）— 远期拆解核查 + M11 接线 L2 召回参数（`recall_top_k`/`recall_threshold` 真生效）。
- 远期 9 项核查：C8 streaming 已交付（陈旧）、M12 数据流契约 B101 已 typed（陈旧）→ 关闭；M11 已接 → 仅剩 6 项。

## ⚠️ 下批前必做

- **L5 拉通**：B158 后累积 1/2。**B159 提交前必须做 L5 拉通**——写 L5 条目 + `bash tools/l5-reset.sh "..."`，且复位提交 subject 须含 `跨批一致性拉通` 触发词（否则 l5-gate git 反推识别不到锚点、锁死）。
- **前端提交先起后端**：`check-theme`/`check-coordination`（Playwright）只自启 Next dev(:3000)，**不启后端**。先 `PYTHONPATH=. HF_HUB_OFFLINE=1 ./venv/bin/uvicorn api.main:app --port 8000` 等 `/health` 200，否则 `ERR_CONNECTION_REFUSED` 判 FAIL。

## 🗺️ 剩余远期（6 项）

- **可执行**：L13 mermaid 懒加载（中·下一批）· M16 client fetch 管道统一（小）· C9 i18n（大）
- **Epic（已拆解，子编号待 sign-off）**：Q2 内容准确性（Q2-1..3）· Q3 前端架构（Q3-1..4）· Q4 DevOps（Q4-1..3）

## 🧭 上下文指针

- 需求链路：`docs/requirements-log.md`（最新 B158）
- 待办看板：`docs/master-backlog.md`（B49 越界段 = 远期拆解映射）
- 路线图：`docs/roadmap.md`
- 提交校验：Phase 1000 Batch 编号连续（B158 → 下一批 B159）
