# 交接断点板（Handoff Board）

> 最后更新: 2026-12-10 (Phase 70 Batch 6 后)
> **规则**：每批 commit 前更新本文件「当前断点」段。新会话首条读本文件即知断点，**无需再记接头暗号**。
> 快速查看：`make handoff` 打印当前断点段。`make check-docs` 基线会自动浮出 `🔖 当前断点` 行（SessionStart hook 每次重启都跑 → 重启即见，无需记暗号），并在断点板落后于需求日志时告警。

---

## 🔖 当前断点（下一步直接做这个）

**Phase 70 Batch 7 已闭环 ✅** — 前端可见文档 grounding：ProcessDrawer 深度抽屉新增 R14「文档 grounding」分节（`getExtra(trace, "rag_grounding")`），镜像「降级追踪」模式。tsc 0 · eslint 0 · vitest 32 pass（+3）· check-theme 7 路由 0 errors。

**下一步 Batch 8 方向待用户 sign-off**（候选，按产品视角优先级）：
1. `documents.enabled` 在 `/documents` 端点强制（当前仅 grounding 门控引用，端点本身不拦）。
2. grounding 开关 `.env` 文档化 / 默认值评估。
3. RAG grounding 端到端浏览器验证（真实文档上传 → 提问 → 抽屉看命中来源）。

- **注意**：**Phase 关闭需用户显式 sign-off**（AI 不得自主标记「完成总结」）。前端提交先起后端。**Batch 8 提交前须 L5 拉通**（Batch 7 累积 1/2 → Batch 8 达 2/2，先 L5 再 commit）。

## 📌 上一步完成

- **Phase 70 Batch 7** — 前端可见文档 grounding：ProcessDrawer 深度抽屉 R14「文档 grounding」分节 + 3 单测。tsc 0 · eslint 0 · vitest 32 pass · check-theme 7 路由 0 errors。
- **Phase 70 Batch 6** — RAG 文档 grounding 接线：`config.py` 加 `rag_grounding_enabled` flag + `chat.py` 检索文档库注入 `doc_chunks` + `api_trace["rag_grounding"]`。含 L5 拉通（Batch 5→6）。make check 1384 pass（+3）。
- **Phase 70 Batch 5** — RAG 机制进 chat（引擎文档 grounding）：`ChatEngine` 5 方法加 `doc_chunks` 参数 + `## 文档片段` 分节 + token 记账。make check 1381 pass（+4）。
- **Phase 70 Batch 4** — 打磨 + 端到端联调：ask 404 友好提示（`askNoMatch`）+ 答案纯文本化（后端 system prompt）+ 真实文档 E2E 验证。make check 1377 · vitest 1848 · check-theme 7 路由 0 errors。含 L5 拉通（Batch 3→4）。
- **Phase 70 Batch 3** — 前端 /rag 上手操作面（上传/列表/检索/问答四合一 + FormData 上传管道）。
- **Phase 70 Batch 2** — RAG 检索 + 端点（DocumentRetriever + document_index + documents router）。
- **Phase 70 Batch 1** — RAG 后端地基（DocumentConfig + v13 迁移 + DocumentStore + DocumentIndexer）。

## ⚠️ 下批前必做

- **L5 拉通**：Batch 5→6 拉通后已复位，累积 0/2。**Batch 8 提交前必须做 L5 拉通**（Batch 7 累积 1/2 → Batch 8 达 2/2，先 L5 再 commit；写 L5 条目 + `bash tools/l5-reset.sh "..."`，复位提交 subject 含 `跨批一致性拉通` 触发词）。
- **前端提交先起后端**：`check-theme`/`check-coordination`（Playwright）只自启 Next dev(:3000)，**不启后端**。先 `PYTHONPATH=. HF_HUB_OFFLINE=1 ./venv/bin/uvicorn api.main:app --port 8000` 等 `/health` 200，否则 `ERR_CONNECTION_REFUSED` 判 FAIL。

## 🗺️ 剩余远期（4 项）

- **可执行**：C9 i18n（大）
- **Epic（已拆解，子编号待 sign-off）**：Q2 内容准确性（Q2-1..3）· Q3 前端架构（Q3-1..4）· Q4 DevOps（Q4-1..3）

## 🧭 上下文指针

- 需求链路：`docs/requirements-log.md`（最新 Phase 70 Batch 4）
- 待办看板：`docs/master-backlog.md`（B49 越界段 = 远期拆解映射）
- 路线图：`docs/roadmap.md`
- 提交校验：Phase 1000 Batch 编号连续（Phase 70 独立编号，不受 Phase 1000 计数器约束）
