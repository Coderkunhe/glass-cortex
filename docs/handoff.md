# 交接断点板（Handoff Board）

> 最后更新: 2026-12-09 (Phase 70 B1 后)
> **规则**：每批 commit 前更新本文件「当前断点」段。新会话首条读本文件即知断点，**无需再记接头暗号**。
> 快速查看：`make handoff` 打印当前断点段。`make check-docs` 基线会自动浮出 `🔖 当前断点` 行（SessionStart hook 每次重启都跑 → 重启即见，无需记暗号），并在断点板落后于需求日志时告警。

---

## 🔖 当前断点（下一步直接做这个）

**继续 Phase 70 B2 — 检索 + 文档问答端点**

- **抓手**：B1 已交付后端地基（`DocumentStore` / `DocumentIndexer` / v13 表）。B2 建 `DocumentRetriever`（embed → search → 取 chunk → dedup/mrr）+ API 端点（`POST /documents/upload` 首个 multipart · `GET /documents` · `POST /documents/search` · `POST /documents/ask` · `DELETE /documents/{id}`）+ `src/bootstrap.py` 挂入 EngineBundle。
- **规模**：🟡 标准（~5 文件 + 新 router）。
- **注意**：B2 提交前须 **L5 拉通**（B159 拉通后累积已 2 批）。

## 📌 上一步完成

- **Phase 70 B1** — RAG 后端地基：`DocumentConfig` 配置分组 + `documents`/`document_chunks` 表（v13 迁移）+ `DocumentStore` CRUD + `DocumentIndexer`（切块 → embed → 独立 usearch → 回写 chunk）。pytest 1368 pass。
- **B160** — M16 fetch 管道统一（`doFetch` 抽出，chatStream 复用）。

## ⚠️ 下批前必做

- **L5 拉通**：B160 已提交，累积 1/2。**B161 提交前必须做 L5 拉通**（写 L5 条目 + `bash tools/l5-reset.sh "..."`，复位提交 subject 含 `跨批一致性拉通` 触发词）。
- **前端提交先起后端**：`check-theme`/`check-coordination`（Playwright）只自启 Next dev(:3000)，**不启后端**。先 `PYTHONPATH=. HF_HUB_OFFLINE=1 ./venv/bin/uvicorn api.main:app --port 8000` 等 `/health` 200，否则 `ERR_CONNECTION_REFUSED` 判 FAIL。

## 🗺️ 剩余远期（4 项）

- **可执行**：C9 i18n（大）
- **Epic（已拆解，子编号待 sign-off）**：Q2 内容准确性（Q2-1..3）· Q3 前端架构（Q3-1..4）· Q4 DevOps（Q4-1..3）

## 🧭 上下文指针

- 需求链路：`docs/requirements-log.md`（最新 B158）
- 待办看板：`docs/master-backlog.md`（B49 越界段 = 远期拆解映射）
- 路线图：`docs/roadmap.md`
- 提交校验：Phase 1000 Batch 编号连续（B159 → 下一批 B160）
