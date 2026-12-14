# 交接断点板（Handoff Board）

> 最后更新: 2026-12-14 (Phase 1000 Batch 173 文档全量同步增量 + 工具链自愈 · Phase 73 安全硬化已完成 · 下一步 Cloudflare 部署)
> **规则**：每批 commit 前更新本文件「当前断点」段。新会话首条读本文件即知断点，**无需再记接头暗号**。
> 快速查看：`make handoff` 打印当前断点段。`make check-docs` 基线会自动浮出 `🔖 当前断点` 行（SessionStart hook 每次重启都跑 → 重启即见，无需记暗号），并在断点板落后于需求日志时告警。

---

## 🔖 当前断点（下一步直接做这个）

**Phase 73 安全硬化 — 全部完成（Batch 1 认证 · Batch 2 限流 · Batch 3 访客不持久化 · Batch 4 前端带 key · Batch 5 文案收尾）**

> 背景：项目改「无服务器 + 内网穿透」部署，且将换电脑。后端 14 router 零认证裸奔；前端 PasswordGate 的 `NEXT_PUBLIC_ADMIN_PASSWORD` 默认 `Coder@9527` 打进 bundle 公网可读。定位「AI 交互体验博客」：无用户体系、单管理员、无涉密。

**分层认证（已 sign-off）**：
- **体验层（访客无需 key）**：只读展示 `/memory` GET 系列 · `/metrics` · `/traces` GET · `/planner/plans` GET · `/documents` GET · `/mcp/tools` · `/lab` GET · `/logs` + 交互 `/chat` `/documents/ask` `/mcp/call` `/planner` POST `/context` `/memory/recall` → 交互端点用**限流**防刷 token。
- **管理/写层（需 `X-API-Key`）**：`/documents/upload` · `/documents/{id}` DELETE · `/memory/decay` · `/memory/facts/{id}/confidence` · `/session/forget` · `/session/reset` · `/profiles`（switch/create/delete）· `/traces/delete-old` · `/admin`。
- 认证方式：`X-API-Key` header + 环境变量 `GLASSCORTEX_API_KEY`（换电脑改 .env 一个值）。

**访客不持久化（方案 B，已 sign-off）**：无 key 的 `/chat` 只返回回复、**不写 facts/episode**（会话内上下文保留）。原因：`fact.py` prompt subject 统一「用户」，访客聊天会污染共享画像（data/default/memory.db）。C（访客沙盒 Profile）记 master-backlog 远期。

**四批拆法（TDD，按序）**：
1. ✅ 后端 `X-API-Key` 认证（管理写端点保护，`/health` 豁免）+ 测试。— **已完成**（`require_api_key` 依赖 + 11 处受保护端点 + 28 tests）
2. ✅ 体验层 LLM 端点限流（`/chat` `/documents/ask` `/planner` POST，按 IP 滑动窗口）+ 测试。— **已完成**（`api/rate_limit.py` + 6 端点 + 5 tests）
3. ✅ 访客 `/chat` 不持久化（无 key 跳过事实抽取/情节落库）+ 测试。— **已完成**（`api/dependencies.py` `is_guest` + `chat.py` 访客走 `generate()` + 5 tests）
4. ✅ 前端请求带 key（管理员登录输入 key，sessionStorage）+ 移除 `Coder@9527` 硬编码默认。— **已完成**（`client.ts` 统一注入 `X-API-Key` + `PasswordGate` 服务端校验 + `AdminShell` 存/清 key + 8 tests）

**关键文件坐标（新会话免调研）**：路由注册 `api/main.py:214-227`（14 router）· CORS `api/main.py:119-122` · 前端 baseURL `frontend/src/lib/api/client.ts:72` · 密码门 `frontend/src/components/admin/PasswordGate.tsx` · 事实 subject `src/memory/fact.py` · chat 流式 `api/routers/chat.py`（SSE）。

**Batch 1 落点**：`api/dependencies.py` 新增 `require_api_key` + `ApiKeyDep`（fail-open + `secrets.compare_digest`）；6 router（documents/memory/session/profiles/traces/admin）11 处管理/写端点加 `dependencies=[ApiKeyDep]`；`tests/test_api_auth.py` 28 tests。认证机制：`X-API-Key` header vs `GLASSCORTEX_API_KEY` env（未设 → fail-open 禁用）。

**Batch 2 落点**：`api/rate_limit.py` 新增 `require_rate_limit`（内存滑动窗口 + 按 IP + `threading.Lock` + fail-open）+ `api/dependencies.py` `RateLimitDep`；3 router 6 端点加 `dependencies=[RateLimitDep]`（`/chat` `/documents/ask` `/planner` classify/generate-plan/detect-replan/reflect）；`tests/test_api_rate_limit.py` 5 tests。限流机制：`RATE_LIMIT_RPM` env（未设 → fail-open 禁用），60s 窗口同一 IP 超 N 次 → 429。

**Batch 3 落点**：`api/dependencies.py` 新增 `is_guest(request)`（认证启用且无有效 key → True，复用 `GLASSCORTEX_API_KEY` + `secrets.compare_digest`）；`api/routers/chat.py` 访客非流式走 `generate()`（纯生成，跳过 episode/fact/trace）、流式 done 跳过 `store_response`、plan 落库加 `not guest` 门；`tests/test_api_guest.py` 5 tests。范围：facts + episode + trace + plan（写 memory.db）访客跳过；语义缓存内存态 + recall/tier/consolidation 已有记忆维护保留。

**下一步**：Phase 73 安全硬化全部完成（Batch 1 认证 → Batch 2 限流 → Batch 3 访客不持久化 → Batch 4 前端带 key → Batch 5 文案收尾）。下一步 = **Cloudflare Tunnel 部署**（测试机 git clone + 内网穿透，地址 `https://cortex.51todo.vip/`）——部署由测试机侧 Claude 执行，注意项见 [`deploy/cloudflare-tunnel.md`](deploy/cloudflare-tunnel.md)。剩余远期见「🗺️ 剩余远期」。

## 📌 上一步完成

- **Phase 1000 Batch 173** — 治理：文档全量同步增量 + 工具链自愈。architecture（补 Phase 73 Batch 5 行 + ADR-012 安全硬化分层认证）· lessons-learned（+ LRN-073 fail-open 分层认证/访客画像隔离 + LRN-074 内容↔实现解耦漂移）· pitfalls（+ 主人无 key 判访客静默停写 + check_docs 验证覆盖 raw grep 漏计）· check_docs.py（验证覆盖口径双标记 + L5/Risk Assessment 豁免 regex 放宽）。check-docs 假阳性清零（371 条覆盖转 ✅）。零代码变更（check_docs.py 仅工具口径）。
- **Phase 73 Batch 5** — 后台登录文案收尾 + Cloudflare 部署注意项。`PasswordGate.tsx` UI 文案「API Key」→「密码」（4 处，底层仍是 API Key 校验）；`PasswordGate.test.tsx` 同步断言；`deploy/cloudflare-tunnel.md` 🆕（拓扑/SSE 100s 超时/`/api` 前缀不剥/CORS/密码=key 映射/验证清单）。tsc 0 · eslint 0 · vitest 1873（零增减）· 含 L5 拉通（B4+B5 累积 2/2，checkpoint 复位）。
- **Phase 73 Batch 4** — 前端请求带 key + 移除硬编码密码。`frontend/src/lib/api/client.ts` 新增 `getApiKey/setApiKey/clearApiKey` + `verifyKey`，`doFetch` 统一注入 `X-API-Key`（JSON/multipart 均带）；`PasswordGate.tsx` 移除 `NEXT_PUBLIC_ADMIN_PASSWORD`/`Coder@9527`，改服务端 `api.verifyKey`（探测 `/admin/health`）+ loading 态 + 文案「API Key」；`AdminShell.tsx` 登录存 key、登出清 key；`page.tsx` 注释更新；`.env.example` 移除 `NEXT_PUBLIC_ADMIN_PASSWORD`。tsc 0 · eslint 0 · vitest 1873（+8）· check-theme 8 路由 0 errors。Phase 73 四批全部交付。
- **Phase 73 Batch 3** — 访客 /chat 不持久化。3 文件（1 新 + 2 改）：`api/dependencies.py` 新增 `is_guest(request)`（认证启用且无有效 key → True，复用 `GLASSCORTEX_API_KEY` + `secrets.compare_digest`）；`api/routers/chat.py` 访客非流式走 `generate()`（纯生成，跳过 episode/fact/trace）、流式 done 跳过 `store_response`、plan 落库加 `not guest` 门；`tests/test_api_guest.py` 5 tests。ruff 0 · mypy 0 · pytest 1456（+5）· 前端零改动。含 L5 拉通（B2+B3 累积 2/2，checkpoint 复位）。
- **Phase 73 Batch 2** — 体验层 LLM 端点限流（核心 LLM 端点）。7 文件（2 新 + 5 改）：`api/rate_limit.py` 新增 `require_rate_limit`（内存滑动窗口 + 按 IP + `threading.Lock` + fail-open）；`api/dependencies.py` 加 `RateLimitDep`；3 router 6 端点加 `dependencies=[RateLimitDep]`（/chat · /documents/ask · /planner classify/generate-plan/detect-replan/reflect）；`.env.example` 加 `RATE_LIMIT_RPM`；`tests/test_api_rate_limit.py` 5 tests。ruff 0 · mypy 0 · pytest 1451（+5）· 前端零改动。
- **Phase 73 Batch 1** — 后端 X-API-Key 认证（管理/写端点保护）。9 文件（2 新 + 7 改）：`api/dependencies.py` 新增 `require_api_key` + `ApiKeyDep`（fail-open + `secrets.compare_digest` 常量时间比较）；6 router 11 处管理/写端点加 `dependencies=[ApiKeyDep]`（documents upload/delete · memory decay/confidence · session forget/reset · profiles switch/create/delete · traces delete-old · admin 全部）；`.env.example` 加 API 认证文档段；`tests/test_api_auth.py` 28 tests。受保护端点 401 参数化 + 豁免端点 + fail-open 全覆盖。ruff 0 · mypy 0 · pytest 1446（+28）· 前端零改动。
- **Phase 66 Batch 179** — ch2.ts FAISS 行为错误声明清理。1 内容文件（ch2.ts · 11 处，20 增/15 删）：IndexFlatIP→usearch MetricKind.Cos、remove_ids 逻辑删除→remove_many 直接删 key、FAISS 是 C++→usearch 是 C++、IVF/IndexLSH→HNSW 近似索引。行为错误声明清零，保留 faiss_id 列名（纯命名债）。tsc 0 · eslint 0 · vitest 1865。
- **Phase 66 Batch 178** — Q2-2 内容准确性 ch2 对照修正（收官）。1 内容文件（ch2.ts · ~60 处修正，225 增/241 删）：数值/配置（_estimate_tokens 公开化、768→384、召回参数、tier 权重、去重阈值、merge +0.145）+ 虚构方法名/公式/逻辑（importance→λ 分档、composite_score 加权求和、FactStore、重要性由 LLM 评估等）+ ~12 段虚构代码片段改真实签名 + 行号漂移 ~20 处。全部答案 stale、零实现 bug。tsc 0 · eslint 0 · vitest 1865。含 L5 拉通（B177+B178，Q2-2 全章收官）+ 对抗审查 13/13 CONFIRMED 补修 1🔴3🟠2🟡。
- **Phase 66 Batch 177** — Q2-2 内容准确性 ch1 对照修正。1 内容文件（ch1.ts · ~55 处修正，82 增/137 删）：虚构伪代码清理（_build_system_prompt 五步组装/_apply_prioritize/normalize_fact/mmr_rerank 旧签名）+ 错误路径（src/web/_context.py、src/recall.py、src/planner.py、SessionState/SessionManager）+ 行号漂移 ~15 处 + 公式错误（composite_score 乘法、MMR lambda 方向颠倒、窗口 64k→4096）+ 模板字段（[时间戳]→[强度]/[置信度]、line→content）。全部答案 stale、零实现 bug。tsc 0 · eslint 0 · vitest 1865。含对抗审查 16/16 CONFIRMED + 补修 3 处。
- **Phase 66 Batch 176** — Q2-2 内容准确性 ch3 对照修正。1 内容文件（ch3.ts · ~45 处修正）：planner.py→intent.py 拆包 + 意图分类 max_tokens/temperature + 行号漂移 ~30 处 + q3.12 记忆引导规划机制（PlanHistoryRetriever 非 embed_fn）。全部答案 stale、零实现 bug。tsc 0 · eslint 0 · vitest 1865。含 L5 拉通（B175+B176）。
- **Phase 66 Batch 175** — Q2-2 内容准确性 ch4 对照修正。1 内容文件（ch4.ts · ~50 处修正）：4 类系统性漂移（estimate_tokens 改名 · cache.py→cache/ 拆包 · 意图分类 5 类中文 · EmbeddingCache FAISS+0.95→OrderedDict）+ 单点事实（路由已交付/压缩阈值/max_tokens 128/record_count property/行号漂移/response 调用点/overflow_applied）。全部答案 stale、零实现 bug。tsc 0 · eslint 0 · vitest 1865。
- **Phase 66 Batch 174** — Q2-2 内容准确性 ch8 对照修正。1 内容文件（ch8.ts · 123 处修正）：planner_max_tokens 128→512 + llm_max_tokens 1024→4096（bugfix 滞后）+ 模型双模型 + 111 处行号漂移 + 对抗审查补修 5 处。全部答案 stale、零实现 bug。tsc 0 · eslint 0 · vitest 1865。含 L5 拉通（B173+B174）。
- **Phase 66 Batch 173** — Q2-2 内容准确性 ch7 对照修正。1 内容文件（ch7.ts · 10 处修正）：q7.1 ApiTrace dataclass→BaseModel + 字段全错 + labLinks 多 description · q7.2 MemoryStore→RecallEngine + RecallItem 联合类型 · q7.5 OnionPanel 概念混淆 · q7.6 format_error_narrative 完全虚构（→ categorizeError + ErrorDisplay）。q7.7 MCP 工具调用零 stale。全部答案 stale、零实现 bug。tsc 0 · eslint 0 · vitest 1865。
- **Phase 66 Batch 172** — Q2-2 内容准确性 ch5 对照修正。1 内容文件（ch5.ts · 13 处修正）：q5.2 session_id/tier 系统性 stale + q5.1 truncated 恒空 + 行号漂移 3 处 + RecallItem 联合类型。全部答案 stale、零实现 bug。tsc 0 · eslint 0 · vitest 1865。含 L5 拉通（B171+B172）。
- **Phase 66 Batch 171** — Q2-2 内容准确性 ch6 对照修正。1 内容文件（ch6.ts · 43 增 37 删）：4 🔴 事实错误修正（q6.1 同步链归属、q6.2/q6.5 衰减公式单位/字段/λ、q6.5 schema 缺字段、q6.1 TokenLedger 方法名）+ 行号漂移修正。全部答案 stale、零实现 bug。tsc 0 · eslint 0 · vitest 1865。
- **Phase 66 Batch 170** — Q2-1 收尾（六术语统一）。8 内容文件：正文英文 1 处 + 首注 40 处（溢出 5/缓存 6/检索 8/预算 6/上下文窗口 4/成本 8/定价 3 章）。代码符号/技术专名保留。含 L5 拉通（B169+B170）+ 对抗审查 0 🔴。
- **Phase 66 Batch 169** — 相似度统一（Q2-1 🟠 第九项）。7 内容文件：正文英文 similarity →「相似度」2 处 + 首注 7 章（ch1/ch2/ch3/ch4/ch5/ch7/ch8）。30 处代码符号保留。tsc 0 · eslint 0 · vitest 1865。
- **Phase 66 Batch 168** — 反思统一（Q2-1 🟠 第八项）。3 内容文件：正文英文 reflection/reflect →「反思」0 处（代码符号保留），首次括号「反思（reflection）」3 章（ch1/ch3/ch8）。tsc 0 · eslint 0 · vitest 1865。含 L5 拉通（B167+B168）。
- **Phase 66 Batch 167** — 向量统一（Q2-1 🟠 第七项）。6 内容文件：正文英文 vector →「向量」0 处（4 处代码符号保留），首次括号「向量（vector）」6 章（ch1/ch2/ch3/ch4/ch5/ch7）。tsc 0 · eslint 0 · vitest 1865。
- **Phase 66 Batch 166** — 嵌入统一（Q2-1 🟠 第六项）。6 内容文件 62 处正文英文 embedding/Embedding →「嵌入」（ch1 16/ch2 30/ch3 1/ch4 6/ch5 6/ch8 3）+ 6 首注；RoPE →「旋转位置编码（RoPE）」。首次括号「嵌入（embedding）」。含 L5 拉通（B165+B166）。
- **Phase 66 Batch 165** — 遗忘统一（Q2-1 🟠 第五项）。6 内容文件 0 处正文 + 6 首注（正文已全中文）。首次括号「遗忘（forgetting）」。代码符号保留。
- **Phase 66 Batch 164** — 衰减统一（Q2-1 🟠 第四项）。6 内容文件 0 处正文 + 6 首注。首次括号「衰减（decay）」。含 L5 拉通（B163+B164）。
- **Phase 66 Batch 163** — 意图统一（Q2-1 🟠 第三项）。8 内容 + 1 工具文件，正文 4 处 + 首注 8 章 + l5-gate 工具链自愈。首次括号「意图（intent）」。
- **Phase 66 Batch 162** — 事实统一（Q2-1 🟠 第二项）。4 内容文件 50 处正文英文 fact→「事实」+ 3 首注 + 1 typo。首次括号「事实（fact）」。含 L5 拉通（B161+B162）。
- **Phase 66 Batch 161** — 情节统一（Q2-1 🟠 首项）。4 内容文件 78 处正文英文 episode→「情节」。首次括号「情节（episode）」。
- **Phase 66 Batch 160** — 计划/规划统一（Q2-1 🔴 第五项 · 第一梯队收尾）。3 内容文件 20 处正文英文 `Plan`/`plan` →「计划」+ 1 处「Plangen」笔误修复。首次括号「计划（plan）」。含 L5 拉通（B158+B159）。
- **Phase 66 Batch 159** — Token 大小写统一（Q2-1 🔴 第四项）。7 内容文件 733 处脚本批量替换（token 682 + tokens 51 → Token/Tokens），代码符号 379 处 + 脚注 ID 2 处保留。
- **Phase 66 Batch 158** — 召回统一（Q2-1 🔴 第三项）。8 内容文件 33 处替换：8 首次括号「召回（recall）」+ 25 正文英文 recall/recalled →「召回」。213 处代码符号保留 + RAGAS Context Recall 保留。
- **Phase 66 B156→B157 L5 拉通** — 对抗审查修复 2 处同章英文括号标注 + 文档定位修正（q2.8→q2.2）。checkpoint 复位。
- **Phase 66 Batch 157** — 三元组统一（Q2-1 🔴 第二项）。ch2.ts 2 处替换：首次英文括号「事实三元组（triple）」+ 正文「每个 triple」→「每个三元组」（q2.2）。全量映射发现 52 行英文 triple 中 50 处为代码符号（`Triple` 类名 + `triple` 变量），保留原样。
- **Phase 66 Batch 156** — 记忆固化统一（Q2-1 🔴 首项）。ch2.ts 30 处替换：错别字「固话」18 处 +「巩固」11 处 + 正文 consolidation 1 处 →「固化」。代码符号保留。
- **Phase 1000 Batch 170** — L5 拉通（B166 累积）+ call_point 残留修复。发现 B166 call_point 修正不彻底：4 处 `TokenLedger.call_point` `"intent"`→`"planner"` + 1 处 `ApiTrace.caller` 注释混淆（真实 `chat`/`compression`）。当场修复 + checkpoint 复位。
- **Phase 1000 Batch 169** — 治理：L5 表述消歧。CLAUDE.md 五层自检分级矩阵点明「L5 频率特殊 = 每 2 批拉通」，消除与 L1-L4「每批」并列的看走眼。纯文档。
- **Phase 66 Batch 155** — Q2-1 术语一致性基线。建 `docs/terminology.md` 术语基线表（20 核心概念）+ 4 决策 sign-off（子编号/Phase 归属/术语原则/括号规则）。
- **Phase 1000 Batch 168** — 治理：规则引用前缀消歧 + B[0-9] 冻结。工程规则 13 追加「引用前缀铁律」+ 扫活跃文档 19/20/21 裸引用补前缀 + master-backlog I-158 冻结 B[0-9] 清理（永不执行）。纯文档。
- **Phase 1000 Batch 167** — 治理：文档全量同步。architecture 补 10 条实现现状 + ADR-011/设计原则「MCP 远期」修正 + lessons-learned 新增 LRN-071/072 + pitfalls 补锚点漂移 + methodology 刷日期戳。4 文档文件，零代码变更。
- **Phase 1000 Batch 166** — 治理：learn 正课 file:line 锚点全量 sweep（45 处，覆盖 ch1/ch2/ch5/ch6/ch7/ch8）。
- **Phase 1000 Batch 165** — 治理：Issue ID 冻结（master-backlog 头部声明 + I-161 去编号）+ CLAUDE.md 工程规则 19/20/21 + methodology.md 落地。纯文档。
- **Phase 1000 Batch 164** — 审查修复 C（🟡 打磨）。`_bounded_int` 夹取测试 3 用例 + `documents_count`→`doc_chunks_count` 命名 + roadmap/research-strategy「五端点」→「六端点」。pytest 1418（+3）· 前端零改动。
- **Phase 1000 Batch 163** — 审查修复 B（🟠 安全硬化）。`_bounded_float` finite 检查 + `_bounded_bool` strengthen + upload 扩展名白名单/分块读 413 + 前端 topK/阈值 `Number.isFinite`。pytest 1415（+4）· vitest 1865（+4）。含 L5 拉通（B162→B163）。
- **Phase 1000 Batch 162** — 审查修复 A。`IndexManager.load()` faiss_id 复用冲突修复（`index.size`→`max(_vectors.keys())+1`）+ `DocumentRetriever.search()` 相似度降序重排 + ch5.ts q5.1 残留锚点补齐。pytest 1411（+2）· vitest 1861。含 L5 拉通（B3→B4→B162）。
- **Phase 72 Batch 4** — 审查收尾。spawn 子 agent 做对抗式跨批审查，结论 pass with fixes：1 🔴（q1.18 l2「文档片段不显示在账本上」→ 实际折叠进 recalled 区）+ 4 🟠 锚点漂移 + 3 🟡，全部当场核实修复。tsc 0 · eslint 0 · vitest 1861。
- **Phase 72 Batch 3** — ch1/ch5 RAG 正课。ch1 新增 q1.18（文档检索片段进入上下文组装）+ ch5 新增 q5.7（文档检索追踪与质量感知）四层正课 + chapters ch1 17→18 · ch5 6→7 + content-integrity 96→98。tsc 0 · eslint 0 · vitest 1861（零新增）。Phase 72 三批全部交付。
- **Phase 72 Batch 2** — ch7 q7.7 工具调用正课。ch7 新增 q7.7 四层正课（工具调用透明化）+ chapters ch7 6→7 + ch3 2 处交叉引用兑现 + content-integrity 95→96。tsc 0 · eslint 0 · vitest 1861（含 L5 拉通 Batch 1→2）。
- **Phase 72 Batch 1** — ch3/ch4 MCP 伏笔兑现。`ch3.ts` `q3.7` 5 处 + `ch4.ts` `q4.3` 2 处，把「MCP Server（未来）」「未接 MCP」「未来的 ToolRegistry」更新为引用 Phase 71 已交付的 `api/routers/mcp.py`（TOOL_REGISTRY + /mcp/tools + /mcp/call）+ /mcp 沙盒。tsc 0 · eslint 0 · vitest 1861（零新增）。
- **Phase 71 Batch 4** — 审查收尾。`McpShell.tsx` threshold 构造改用 `Number.isFinite`（修 0 篡改 + memory_search 默认阈值契约漂移）+ `McpShell.test.tsx` threshold=0 防回归 + `test_stream.py` 流式 done 合并 tool_calls 断言。make check 1409（+1）· vitest 1861（+1）。
- **Phase 71 Batch 3** — R16 工具调用决策链。`chat.py` 埋点 `tool_calls` 决策链（memory_search=recall + document_search=rag_grounding）+ `ProcessDrawer` R16 分节。make check 1408（+2）· vitest 1860（+3）· check-theme 8 路由 0 errors。含 L5 拉通（Batch 2→3）。
- **Phase 71 Batch 2** — 前端 /mcp 沙盒。`McpShell.tsx` 两栏操作面（左工具注册表 + 右手动调用）+ `page.tsx` + `types-mcp.ts` 三类型 + `client.ts` listMcpTools/callMcpTool + navLinks `/mcp` + `McpShell.test.tsx` 5 tests。tsc 0 · eslint 0 · vitest 1857（+5）· check-theme 8 路由 0 errors（含 /mcp）。
- **Phase 71 Batch 1** — 后端 MCP 演示 server。`api/routers/mcp.py`（GET /mcp/tools 工具注册表 + POST /mcp/call 工具调用）+ `api/schemas.py` 3 模型 + `main.py` include_router + `test_api_mcp.py` 6 tests。自研轻量 MCP 结构零 mcp 依赖。make check 1406（+6）。含 L5 拉通（Batch 161→Phase 71 Batch 1）。
- **Phase 1000 Batch 161** — I-158 commit message BN 简写机械防呆。`tools/commit-msg.sh`（commit-msg hook 阻断 `\bB[0-9]+\b`）+ `Makefile` setup/hooks 接入 + 帮助文案。make check 1400（零回归）。docs 5,824 处历史简写判定为考古层，不逆向强制。
- **Phase 70 Batch 12** — DocumentRetriever 骨架测试补齐（3 边界用例）+ L5 拉通（11→12）。`test_document_retriever.py` 6 tests；make check 1400（+3）。`tools/l5-reset.sh` 复位 checkpoint。
- **Phase 70 Batch 11** — I-160 `/rag` 禁用态 UX。`api/routers/documents.py` 加 `GET /documents/status`（`DocumentLibraryStatus`，不设 503 门禁）；`RagShell` 开关探测 + 禁用态横幅 + 隐藏控件（`header` 变量 + 提前返回）。make check 1397（+1）· vitest 1852（+1）· check-theme 双态 0 errors。
- **Phase 70 Batch 10** — 文档库总开关 `documents.enabled` 端点强制。`documents.py` 加 `_require_documents_enabled()` 惰性读开关（503），五端点 gate；`test_api_documents.py` 加 `enabled` 参数 + 禁用测试。make check 1396（+1）· 含 L5 拉通（9→10）。
- **Phase 70 Batch 9** — 修复 I-159 文档上传段错误 + E2E 贯通。`document_index.py` magic 校验 + `check_grounding.py` 选择器修复 + `test_document_index.py`（5 单测）。make check 1395（+5）· E2E live 贯通。
- **Phase 70 Batch 8** — RAG grounding env 接线 + E2E 验证工具 + **发现 I-159**。`config.py` 惰性 env property、`tools/check_grounding.py`、`IntentPill` aria-label、`Makefile check-grounding`、`.env.example`。make check 1390（+6）· vitest 1851 · 含 L5 拉通（Batch 7→8）。
- **Phase 70 Batch 7** — 前端可见文档 grounding：ProcessDrawer 深度抽屉 R14「文档 grounding」分节 + 3 单测。tsc 0 · eslint 0 · vitest 32 pass · check-theme 7 路由 0 errors。
- **Phase 70 Batch 6** — RAG 文档 grounding 接线：`config.py` 加 `rag_grounding_enabled` flag + `chat.py` 检索文档库注入 `doc_chunks` + `api_trace["rag_grounding"]`。含 L5 拉通（Batch 5→6）。make check 1384 pass（+3）。
- **Phase 70 Batch 5** — RAG 机制进 chat（引擎文档 grounding）：`ChatEngine` 5 方法加 `doc_chunks` 参数 + `## 文档片段` 分节 + token 记账。make check 1381 pass（+4）。
- **Phase 70 Batch 4** — 打磨 + 端到端联调：ask 404 友好提示（`askNoMatch`）+ 答案纯文本化（后端 system prompt）+ 真实文档 E2E 验证。含 L5 拉通（Batch 3→4）。
- **Phase 70 Batch 3** — 前端 /rag 上手操作面（上传/列表/检索/问答四合一 + FormData 上传管道）。
- **Phase 70 Batch 2** — RAG 检索 + 端点（DocumentRetriever + document_index + documents router）。
- **Phase 70 Batch 1** — RAG 后端地基（DocumentConfig + v13 迁移 + DocumentStore + DocumentIndexer）。

## ⚠️ 下批前必做

- **🚨 部署节奏警示（对抗审查 🟠）→ ✅ 已由 Batch 4 解决**：Batch 3 曾要求「前端带 key 前勿在生产设 key 部署」——否则主人 Web UI 发 `/chat` 被判访客、记忆静默停写。Batch 4 已让前端统一带 `X-API-Key`，此缺口补齐，可正常设 `GLASSCORTEX_API_KEY` 部署。
- **I-159 已修复** ✅：损坏 `documents.usearch` → `get_document_index` magic 校验 + 删除重建。E2E 跑通验证方式：`DOCUMENTS__ENABLED=1 DOCUMENTS__RAG_GROUNDING_ENABLED=1` 起后端 → `make check-grounding`。
- **L5 拉通**：Phase 73 Batch 2+3 已拉通、Batch 4+5 已拉通（checkpoint 已复位）。下下批（若有）才需拉通。
- **前端提交先起后端**：`check-theme`/`check-coordination`（Playwright）只自启 Next dev(:3000)，**不启后端**。先 `PYTHONPATH=. HF_HUB_OFFLINE=1 ./venv/bin/uvicorn api.main:app --port 8000` 等 `/health` 200，否则 `ERR_CONNECTION_REFUSED` 判 FAIL。

## 🗺️ 剩余远期（4 项）

- **可执行**：C9 i18n（大）
- **Epic（已拆解，子编号待 sign-off）**：Q2 内容准确性（Q2-1..3）· Q3 前端架构（Q3-1..4）· Q4 DevOps（Q4-1..3）

## 🧭 上下文指针

- 需求链路：`docs/requirements-log.md`（最新 Phase 70 Batch 4）
- 待办看板：`docs/master-backlog.md`（B49 越界段 = 远期拆解映射）
- 路线图：`docs/roadmap.md`
- 提交校验：Phase 1000 Batch 编号连续（Phase 70 独立编号，不受 Phase 1000 计数器约束）
