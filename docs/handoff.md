# 交接断点板（Handoff Board）

> 最后更新: 2026-12-09 (B159 后)
> **规则**：每批 commit 前更新本文件「当前断点」段。新会话首条读本文件即知断点，**无需再记接头暗号**。
> 快速查看：`make handoff` 打印当前断点段。`make check-docs` 基线会自动浮出 `🔖 当前断点` 行（SessionStart hook 每次重启都跑 → 重启即见，无需记暗号），并在断点板落后于需求日志时告警。

---

## 🔖 当前断点（下一步直接做这个）

**继续 B160 M16 — client.ts fetch 管道统一**

- **抓手**：`frontend/src/lib/api/client.ts` 无 request/response interceptor；`chatStream` 与普通 `request` 各走各的 fetch 管道，未复用。
- **改法**：统一 fetch 管道（`chatStream` 复用 `request`），技术债、用户零感知。
- **规模**：🟢 小（master-backlog M16「低」复杂度，收窄为「统一 fetch 管道，chatStream 复用 request」）。
- **注意**：前端提交前先起后端（见下方「下批前必做」）。

## 📌 上一步完成

- **B159** — L13 mermaid 懒加载提速：`MermaidDiagram.tsx` 静态 import → useEffect 内 `await import("mermaid")`，mermaid 退出 /learn 首屏 bundle。
- 远期拆解：L13 已闭环 → 剩余 Q2/Q3/Q4（已拆解）+ C9/M16 共 5 项。

## ⚠️ 下批前必做

- **L5 拉通**：B159 已拉通复位，累积 0/2。B160 后累积 1/2，**B161 提交前必须做 L5 拉通**（写 L5 条目 + `bash tools/l5-reset.sh "..."`，复位提交 subject 含 `跨批一致性拉通` 触发词）。
- **前端提交先起后端**：`check-theme`/`check-coordination`（Playwright）只自启 Next dev(:3000)，**不启后端**。先 `PYTHONPATH=. HF_HUB_OFFLINE=1 ./venv/bin/uvicorn api.main:app --port 8000` 等 `/health` 200，否则 `ERR_CONNECTION_REFUSED` 判 FAIL。

## 🗺️ 剩余远期（5 项）

- **可执行**：M16 client fetch 管道统一（小·下一批）· C9 i18n（大）
- **Epic（已拆解，子编号待 sign-off）**：Q2 内容准确性（Q2-1..3）· Q3 前端架构（Q3-1..4）· Q4 DevOps（Q4-1..3）

## 🧭 上下文指针

- 需求链路：`docs/requirements-log.md`（最新 B158）
- 待办看板：`docs/master-backlog.md`（B49 越界段 = 远期拆解映射）
- 路线图：`docs/roadmap.md`
- 提交校验：Phase 1000 Batch 编号连续（B159 → 下一批 B160）
