# 交接断点板（Handoff Board）

> 最后更新: 2026-12-10 (Phase 70 B3 后)
> **规则**：每批 commit 前更新本文件「当前断点」段。新会话首条读本文件即知断点，**无需再记接头暗号**。
> 快速查看：`make handoff` 打印当前断点段。`make check-docs` 基线会自动浮出 `🔖 当前断点` 行（SessionStart hook 每次重启都跑 → 重启即见，无需记暗号），并在断点板落后于需求日志时告警。

---

## 🔖 当前断点（下一步直接做这个）

**继续 Phase 70 B4 — 前端 /rag 打磨 + 端到端联调**

- **抓手**：B3 已交付 /rag 上手操作面（上传/列表/检索/问答 + FormData 上传管道 + 浏览器门禁覆盖 /rag）。B4 做端到端联调与打磨：真实文件上传→检索→问答闭环验证、空态/错误态/加载态走查、移动端响应式复查。
- **规模**：🟡 标准（前端为主）。
- **注意**：前端提交先起后端（check-theme/check-coordination 需 `/health` 200）。**B4 提交前须 L5 拉通**（B3 后累积 1/2）。

## 📌 上一步完成

- **Phase 70 B3** — 前端 /rag 上手操作面：`types-rag.ts`（7 类型）+ `client.ts` doFetch FormData 分支 + RAG 五方法 + `app/rag/page.tsx` + `components/rag/RagShell.tsx`（四合一）+ navLinks `/rag` + check_theme 路由表补 `/rag`。tsc 0 · eslint 0 · vitest 1847（+10）· check-theme 7 路由 0 errors。
- **Phase 70 B2** — RAG 检索 + 端点：`DocumentRetriever` + `document_index` 懒加载单例 + `api/routers/documents.py`（upload/list/search/ask/delete）+ 8 tests。
- **Phase 70 B1** — RAG 后端地基：`DocumentConfig` + v13 迁移 + `DocumentStore` + `DocumentIndexer`。

## ⚠️ 下批前必做

- **L5 拉通**：B2 拉通后已复位，B3 累积 1/2。**B4 提交前必须做 L5 拉通**（写 L5 条目 + `bash tools/l5-reset.sh "..."`，复位提交 subject 含 `跨批一致性拉通` 触发词）。
- **前端提交先起后端**：`check-theme`/`check-coordination`（Playwright）只自启 Next dev(:3000)，**不启后端**。先 `PYTHONPATH=. HF_HUB_OFFLINE=1 ./venv/bin/uvicorn api.main:app --port 8000` 等 `/health` 200，否则 `ERR_CONNECTION_REFUSED` 判 FAIL。

## 🗺️ 剩余远期（4 项）

- **可执行**：C9 i18n（大）
- **Epic（已拆解，子编号待 sign-off）**：Q2 内容准确性（Q2-1..3）· Q3 前端架构（Q3-1..4）· Q4 DevOps（Q4-1..3）

## 🧭 上下文指针

- 需求链路：`docs/requirements-log.md`（最新 Phase 70 B3）
- 待办看板：`docs/master-backlog.md`（B49 越界段 = 远期拆解映射）
- 路线图：`docs/roadmap.md`
- 提交校验：Phase 1000 Batch 编号连续（Phase 70 独立编号，不受 Phase 1000 计数器约束）
