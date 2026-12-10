# 交接断点板（Handoff Board）

> 最后更新: 2026-12-10 (Phase 70 Batch 8 后)
> **规则**：每批 commit 前更新本文件「当前断点」段。新会话首条读本文件即知断点，**无需再记接头暗号**。
> 快速查看：`make handoff` 打印当前断点段。`make check-docs` 基线会自动浮出 `🔖 当前断点` 行（SessionStart hook 每次重启都跑 → 重启即见，无需记暗号），并在断点板落后于需求日志时告警。

---

## 🔖 当前断点（下一步直接做这个）

**Phase 70 Batch 8 已闭环 ✅** — RAG grounding env 接线 + E2E 验证工具。`_env_bool` 惰性读 env（`DOCUMENTS__ENABLED`/`DOCUMENTS__RAG_GROUNDING_ENABLED`），`tools/check_grounding.py` 按需 E2E 脚本，IntentPill 加 aria-label。make check 1390（+6）· tsc 0 · vitest 1851 · L5 拉通已复位。

**🔴 阻塞（下一步先修这个）**：Batch 8 的 E2E live 运行发现 **`POST /documents/upload` 使后端 SIGSEGV**（usearch `add_many` → numkong SIMD `invoke_numkong`），登记 **I-159**（master-backlog P0 待修）。纯脚本/单测不复现，仅完整 uvicorn 进程复现；`--loop asyncio`、`OMP_NUM_THREADS=1`、线程池 offload 均无效——疑似 usearch 2.25.3 + numkong 7.7.0 在 Python 3.14 / Apple Silicon 的 native 兼容 bug。

**下一步 Batch 9 候选**（按产品视角优先级）：
1. 🔴 **修 I-159**（文档上传段错误）——RAG 全特性上线的硬阻塞，最高优先。
2. I-159 修复后跑通 `make check-grounding` 完成 E2E 验证闭环。
3. 原候选：`documents.enabled` 端点强制（I-159 修复后才有意义）。

- **注意**：**Phase 关闭需用户显式 sign-off**（AI 不得自主标记「完成总结」）。前端提交先起后端。

## 📌 上一步完成

- **Phase 70 Batch 8** — RAG grounding env 接线 + E2E 验证工具 + **发现 I-159**。`config.py` 惰性 env property、`tools/check_grounding.py`、`IntentPill` aria-label、`Makefile check-grounding`、`.env.example`。make check 1390（+6）· vitest 1851 · 含 L5 拉通（Batch 7→8）。
- **Phase 70 Batch 7** — 前端可见文档 grounding：ProcessDrawer 深度抽屉 R14「文档 grounding」分节 + 3 单测。tsc 0 · eslint 0 · vitest 32 pass · check-theme 7 路由 0 errors。
- **Phase 70 Batch 6** — RAG 文档 grounding 接线：`config.py` 加 `rag_grounding_enabled` flag + `chat.py` 检索文档库注入 `doc_chunks` + `api_trace["rag_grounding"]`。含 L5 拉通（Batch 5→6）。make check 1384 pass（+3）。
- **Phase 70 Batch 5** — RAG 机制进 chat（引擎文档 grounding）：`ChatEngine` 5 方法加 `doc_chunks` 参数 + `## 文档片段` 分节 + token 记账。make check 1381 pass（+4）。
- **Phase 70 Batch 4** — 打磨 + 端到端联调：ask 404 友好提示（`askNoMatch`）+ 答案纯文本化（后端 system prompt）+ 真实文档 E2E 验证。含 L5 拉通（Batch 3→4）。
- **Phase 70 Batch 3** — 前端 /rag 上手操作面（上传/列表/检索/问答四合一 + FormData 上传管道）。
- **Phase 70 Batch 2** — RAG 检索 + 端点（DocumentRetriever + document_index + documents router）。
- **Phase 70 Batch 1** — RAG 后端地基（DocumentConfig + v13 迁移 + DocumentStore + DocumentIndexer）。

## ⚠️ 下批前必做

- **修 I-159**：先看 `docs/master-backlog.md` I-159 的完整诊断（usearch numkong SIGSEGV）。疑似 usearch/numkong 版本问题，可尝试 downgrade usearch 或 numkong，或换 metric。修复后用 `DOCUMENTS__ENABLED=1 DOCUMENTS__RAG_GROUNDING_ENABLED=1` 起后端，`make check-grounding` 跑通「抽屉命中来源」断言。
- **L5 拉通**：Batch 7→8 已拉通复位，累积 0/2。Batch 10 提交前须再做 L5。
- **前端提交先起后端**：`check-theme`/`check-coordination`（Playwright）只自启 Next dev(:3000)，**不启后端**。先 `PYTHONPATH=. HF_HUB_OFFLINE=1 ./venv/bin/uvicorn api.main:app --port 8000` 等 `/health` 200，否则 `ERR_CONNECTION_REFUSED` 判 FAIL。

## 🗺️ 剩余远期（4 项）

- **可执行**：C9 i18n（大）
- **Epic（已拆解，子编号待 sign-off）**：Q2 内容准确性（Q2-1..3）· Q3 前端架构（Q3-1..4）· Q4 DevOps（Q4-1..3）

## 🧭 上下文指针

- 需求链路：`docs/requirements-log.md`（最新 Phase 70 Batch 4）
- 待办看板：`docs/master-backlog.md`（B49 越界段 = 远期拆解映射）
- 路线图：`docs/roadmap.md`
- 提交校验：Phase 1000 Batch 编号连续（Phase 70 独立编号，不受 Phase 1000 计数器约束）
