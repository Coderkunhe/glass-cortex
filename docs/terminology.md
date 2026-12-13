# 术语基线表（Terminology Baseline）

> **用途**：Q2-1 术语一致性审计的单一真相源。定义 learn 课程每个核心概念的标准叫法，列出各章变体分布，指导 Q2-1 后续统一批的执行与验证。
> **标准叫法原则**：中文为主 + 首次英文括号（用户 2026-12-13 sign-off）。
> **英文括号规则**（2026-12-13 用户确认）：每个章节内该术语**首次出现**时标注英文原文「固化（consolidation）」，同章后续只用中文。
> **计数口径**：下表「变体分布」为 `grep` 匹配**行数**（含派生词，如 `token` 匹配 `tokens`/`token_ledger`），是分布指标而非精确词频。精确替换须在统一批逐处判断上下文。
> **最后更新**：2026-12-13（Phase 66 Batch 170）

---

## 一、标准叫法总览

| # | 概念 | 标准叫法 | 英文 | 严重度 |
|:--:|------|---------|------|:---:|
| 1 | 记忆固化 | 固化 | consolidation | 🔴 |
| 2 | 三元组 | 三元组 | triple | 🔴 |
| 3 | Token | Token | —（首字母大写） | 🔴 |
| 4 | 计划 / 规划 | 计划 / 规划（区分，见 §三） | plan / planning | 🔴 |
| 5 | 召回 | 召回 | recall | 🔴 |
| 6 | 检索 | 检索 | retrieval | 🟠 |
| 7 | 嵌入 | 嵌入 | embedding | 🟠 |
| 8 | 向量 | 向量 | vector | 🟠 |
| 9 | 遗忘 | 遗忘 | forgetting | 🟠 |
| 10 | 事实 | 事实 | fact | 🟠 |
| 11 | 情节 | 情节 | episode | 🟠 |
| 12 | 意图 | 意图 | intent | 🟠 |
| 13 | 反思 | 反思 | reflection | 🟠 |
| 14 | 相似度 | 相似度 | similarity | 🟠 |
| 15 | 衰减 | 衰减 | decay | 🟠 |
| 16 | 溢出 | 溢出 | overflow | 🟠 |
| 17 | 缓存 | 缓存 | cache | 🟠 |
| 18 | 上下文窗口 | 上下文窗口 | context window | 🟢 |
| 19 | 预算 | 预算 | budget | 🟢 |
| 20 | 成本 / 定价 | 成本 / 定价（区分，见 §三） | cost / pricing | 🟢 |

> 🔴 = 三套叫法并存或大规模混用，优先统一 · 🟠 = 中英混用 · 🟢 = 基本一致，仅零星英文收尾。

---

## 二、变体分布明细

### 🔴 严重混用

**1. 记忆固化** — 标准：固化（consolidation）✅ B156 已统一
| 章 | 固化 | 巩固 | consolidation |
|:--:|:--:|:--:|:--:|
| ch1 | 4 | 0 | 0 |
| ch2 | 39 | 0 | 代码符号保留 |
| ch3 | 3 | 0 | 0 |
| ch8 | 1 | 0 | 代码符号保留 |

→ B156 已统一（30 处）：错别字「固话」18 处（**B155 基线表遗漏的第四变体**，q2.7 整节系统性错写）+「巩固」11 处 + 正文英文 consolidation 1 处 →「固化」。代码符号（`consolidation_enabled`/`ConsolidationCore`/`consolidate.py`）保留原样。首次英文括号保留 ch2 q2.7 l1（固化（consolidation））。L5 拉通（B156→B157）补 2 处同章二次英文标注：q2.7 前沿「隔夜批处理固化（Overnight Consolidation）」+ q2.27 标题「记忆固化（Consolidation）」→ 去英文括号；保留 q2.27 学术对照「记忆固化」（Memory Consolidation）（认知心理学标准术语）。⚠️ 首次括号选 q2.7 而非 q2.4——ch2「固化」真正首次出现在 q2.4 四象限表（表格单元格塞不下括号），选正式定义章 q2.7 标注。

**2. 三元组** — 标准：三元组（triple）✅ B157 已统一
| 章 | 三元组 | triple |
|:--:|:--:|:--:|
| ch1 | 2 | 2 |
| ch2 | 92 | 代码符号保留 |
| ch3-8 | 12 | 0 |

→ B157 已统一：ch2 52 行英文 triple 中 50 处为代码符号（`Triple` 类名 + `triple`/`triples`/`ex_triple`/`existing_triples` 变量 + `Triple.from_content()`/`Triple.predicate_key`/`_parse_triples()`/`_dedup_and_store()` 方法/函数名），保留原样；正文英文词仅 1 处（q2.2「每个 triple」→「每个三元组」）+ 首次英文括号标注（q2.1「事实三元组（triple）」）。代码符号保留规则与 #1 固化一致。

**3. Token 大小写** — 标准：Token（首字母大写）✅ B159 已统一
| 章 | Token | token |
|:--:|:--:|:--:|
| ch1 | 42 | 210 |
| ch2 | 10 | 30 |
| ch3 | 17 | 54 |
| ch4 | 115 | 345 |
| ch5 | 30 | 45 |
| ch7 | 26 | 25 |
| ch8 | 5 | 46 |

→ B159 已统一（脚本批量 733 处）：正文独立 token 682 + tokens 51 → Token/Tokens。代码符号保留 379 处（`token_ledger` 等 69 + `prompt_tokens` 等 310）。脚注 ID `[^token-est]` 保留小写。

**4. 计划 / 规划** — 标准：计划（plan）/ 规划（planning），语义区分见 §三 ✅ B160 已统一
| 章 | 计划 | 规划 | plan |
|:--:|:--:|:--:|:--:|
| ch1 | 2 | 14 | 代码符号保留 |
| ch3 | 160 | 251 | 代码符号保留 |
| ch8 | 12 | 23 | 代码符号保留 |

→ B160 已统一（正文 20 处 + 1 笔误）：正文英文 `Plan`/`plan` 译「计划」（ch3 18 · ch8 1 · ch5 1），首次英文括号「计划（plan）」标注于 ch3 已交付方向列表「计划（plan）生成/存储」。代码符号（`planner`/`plan.py`/`PlanGenerator`/`PlanStore`/`PlanResult`/`plan_runs`/`plan_subtasks`/意图值 `plan`/mermaid 节点 `PLAN` 等）保留。`planning` 无正文英文残留（「任务规划」全中文），唯 2 处术语标题括号正序化（plan verification / planning with tool uncertainty）。附带修复 ch3 标题「Plangen」→「PlanGenerator」笔误。

**5. 召回** — 标准：召回（recall）✅ B158 已统一
| 章 | 召回 | recall |
|:--:|:--:|:--:|
| ch1 | 92 | 47 |
| ch2 | 140 | 91 |
| ch4 | 53 | 28 |
| ch5 | 59 | 41 |
| ch6 | 20 | 5 |
| ch7 | 27 | 17 |
| ch8 | 15 | 14 |

→ B158 已统一：8 章首次英文括号「召回（recall）」补标注 + 25 处正文英文 recall/recalled →「召回」。代码符号（`RecallEngine.recall()`/`recall.py`/`recall_log`/`last_recall`/`recall_threshold`/zone key/intent 值/四区表格首列）保留；RAGAS 指标 `Context Recall`（检索域召回率，非记忆召回）保留。与「检索（retrieval）」区分见 §三。

### 🟠 中英混用

**6. 检索** — 标准：检索（retrieval）✅ B170 已统一

→ B170 已统一（正文 0 处替换 + 首注 8 章）：正文英文 `retrieval`/`retriev*` 仅代码符号（`DocumentRetriever`/`PlanHistoryRetriever`/`RecallEngine.recall()`/Stripe `retrieve()` 方法等），保留原样；首次英文括号「检索（retrieval）」技术义 8 章（ch1 信息检索 · ch2 检索阶段语义聚合 · ch3 知识库检索 · ch4 预算感知排序 · ch5 检索阶段 · ch6 系统检索 · ch7 FAISS 向量检索 · ch8 LLM 或检索）。技术专名保留（`Maximal Marginal Relevance (MMR)`/`Retrieval-Interleaving`/`Budget-Constrained Retrieval`/`ReAR`）。与「召回（recall）」区分见 §三。

**7. 嵌入** — 标准：嵌入（embedding）✅ B166 已统一

→ B166 已统一（正文 62 处替换 + 首注 6 章）：正文英文 `embedding`/`Embedding`/`embeddings` →「嵌入」（ch1 16 · ch2 30 · ch3 1 · ch4 6 · ch5 6 · ch8 3）。首次英文括号「嵌入（embedding）」技术义 6 章（ch1 语义粒度 · ch2 向量嵌入 · ch3 相似度 · ch4 嵌入向量 · ch5 偏差 · ch8 模型加载）。代码符号保留（`embed.py`/`EmbeddingCache`/`self.embed()`/`self.embedder.embed()`/`"embedding"` call_point 字符串/`mem["embedding"]`/`embedding: list`/mermaid `EMBED` 节点/ledger 输出 等）。动词义「嵌入」（ch3 任务规划嵌入/ch7 局部嵌入/ch2 知识网络嵌入）不落首注。技术专名 `Rotary Position Embedding / RoPE` →「旋转位置编码（RoPE）」（用户指定）；ch4:986 `Embedding 调用`（账本 call_point 名）保留英文。

**8. 向量** — 标准：向量（vector）✅ B167 已统一

→ B167 已统一（正文 0 处替换 + 首注 6 章）：正文英文 `vector` 仅 4 处且均为代码符号（`kept_vectors`/`kept_vec`/`.vector` 属性），保留原样；首次英文括号「向量（vector）」技术义 6 章（ch1 FAISS 向量索引 · ch2 稠密向量定义 · ch3 向量检索 · ch4 算出向量 · ch5 向量空间 · ch7 FAISS 向量检索）。ch6 无「向量」不落首注；ch8「向量」仅出现于 mermaid 节点（384 维向量）与表格派生词（嵌入向量化），无正文锚点不落首注。与「嵌入」关系见 §三。

**9. 遗忘** — 标准：遗忘（forgetting）✅ B165 已统一

→ B165 已统一（正文 0 处 + 首注 6 处）：正文已全用中文「遗忘」，无英文 `forget`/`forgetting` 正文需译（唯一英文 forgetting 是 ch6:256 认知科学专名「时间依赖遗忘 (time-dependent forgetting)」「线索依赖遗忘 (cue-dependent forgetting)」，保留）。首次英文括号「遗忘（forgetting）」技术义 6 章（ch1 遗忘曲线 · ch2 遗忘引擎 · ch5 选择性遗忘 · ch6 记忆系统遗忘 · ch7 遗忘速率 · ch8 遗忘引擎）。代码符号保留（`forget.py`/`ForgettingEngine`/`self.forgetting`/`FORGET` mermaid/`DecayEngine.decay_all()` 等）。ch3/ch4 无中文「遗忘」，不落首注。

**10. 事实** — 标准：事实（fact）✅ B162 已统一
| 章 | 事实 | fact |
|:--:|:--:|:--:|
| ch1 | 62 | 代码符号保留 |
| ch2 | 548 | 代码符号保留 |
| ch5 | 10 | 代码符号保留 |
| ch8 | 64 | 代码符号保留 |

→ B162 已统一（42 处正文 + 3 首注 + 1 typo）：正文英文 `fact`/`Fact`/`facts` →「事实」（ch1 7 · ch2 31 · ch5 1 · ch8 3），每章首次「事实（fact）」（ch1/ch2/ch8）。附带修 ch2:1159「法典」→「事实」typo。代码符号保留（`fact.py`/`FactExtractor`/`FactStore`/`add_fact()`/`facts` 表/`fact_initial_confidence`/`fact_extraction` 调用点/mermaid `FACT` 节点等）。ch4/ch7 全为 `fact_extraction` 调用点/`FactExtractor` 类，0 处正文翻译。与「情节（episode）」区分（语义记忆 vs 情节记忆）。

**11. 情节** — 标准：情节（episode）✅ B161 已统一
| 章 | 情节 | episode |
|:--:|:--:|:--:|
| ch1 | 8 | 代码符号保留 |
| ch2 | 40 | 代码符号保留 |
| ch5 | 27 | 代码符号保留 |
| ch6 | 3 | 代码符号保留 |

→ B161 已统一（78 处正文）：英文 `episode`/`Episode`/`episodes` →「情节」，每章首次英文括号「情节（episode）」。代码符号保留（`add_episode()`/`delete_episode()`/`get_episodes_by_faiss_id()`/`get_all_episodes()`/`_store_episode()`/`episodes` 表/`episode_id`/`source_episode_id`/`episode` 变量/类型 `episode: Episode`/SQL `CREATE TABLE episodes`/字符串字面量 `"episode"`/mermaid `episode:` 节点标签等）。与「事实（fact）」区分（语义记忆 vs 情节记忆）。

**12. 意图** — 标准：意图（intent）✅ B163 已统一

→ B163 已统一（正文 4 处 + 首注 8 处）：正文英文 `intent` →「意图」（ch3 4 处）。首次英文括号「意图（intent）」每章一次（8 章）。代码符号保留（`intent.py`/`classify_intent()`/`_parse_intent()`/`_classify_via_api()`/`IntentResult`/`INTENT_CATEGORIES`/`IntentClassifier`/`intent_result`/`intent_category`/`intent_task`/`original_intent`/`revised_intent`/`fallback_intent`/`record_intent_classification`/字符串 `"intent"`/`ChatResponse.intent`/mermaid `INTENT` 节点 ID 等）。技术专名保留（`Intent Drift`/`Multi-Intent`/`Dual Intent and Entity Transformer`/`Intent Classification`/`intent reversal`）。口语义「意图」（查询意图/用户意图/设计意图/矛盾的意图）不落首注。

**13. 反思** — 标准：反思（reflection）✅ B168 已统一

→ B168 已统一（正文 0 处替换 + 首注 3 章）：正文英文 `reflection`/`reflect` 仅代码符号（`reflection.py`/`ReflectionEngine`/`reflect()`/`ReflectionResult`/`reflection_insights`/`REFLECT` mermaid/`_REFLECTION_MAX_TOKENS` 等），保留原样；首次英文括号「反思（reflection）」技术义 3 章（ch1 执行后的反思 · ch3 执行后反思 · ch8 反思能力）。ch8:437 表格「事后反思（Reflection）」大写为模块专名（同表「（Replan）/（Conflict）」），保留。其余章（ch2/ch4/ch5/ch6/ch7）无「反思」不落首注。

**14. 相似度** — 标准：相似度（similarity）✅ B169 已统一

→ B169 已统一（正文 2 处替换 + 首注 7 章）：正文英文 `similarity` 仅 2 处（ch2:1904 评分排序公式「similarity × strength × importance」→「相似度」、ch8:13 召回 score「similarity × confidence」→「相似度」），其余 30 处英文均为代码符号（变量 `similarity`/`similarity_threshold`/`max_similarity`/`query_similarity`、函数 `cosine_similarity()`/`cosine_sim()`、JSON 键 `"similarity"`、类型 `similarity: float | None`、mermaid 标签、FAISS 专名 `Facebook AI Similarity Search`），保留原样。首次英文括号「相似度（similarity）」技术义 7 章（ch1 相似度比较 · ch2 相似度搜索 · ch3 历史经验相似度 · ch4 缓存命中相似度 · ch5 阈值过滤相似度 · ch7 余弦相似度 · ch8 召回 score）。ch6 无「相似度」不落首注。ch2:3297 预置公式对照「相似度 (similarity) × 强度 (strength) × 重要性 (importance)」（半角括号，公式 glossary）保留原样。ch2:1904 公式中 `strength`/`importance` 英文属非 20 术语范围，未译。

**15. 衰减** — 标准：衰减（decay）✅ B164 已统一

→ B164 已统一（正文 0 处 + 首注 6 处）：正文已全用中文「衰减」，无英文 `decay` 正文需译（3 处独立 decay 均为代码符号：字符串字面量 `"decay"`/枚举值 `decay`/已标注特征名 `Protect Decay`）。首次英文括号「衰减（decay）」技术义 6 章（ch1 时间衰减 · ch2 强化/衰减 · ch5 衰减率 · ch6 衰减计算 · ch7 衰减曲线 · ch8 遗忘衰减）。代码符号保留（`decay_all`/`decay_lambda`/`DECAY`/`DecayEngine`/`decayLambda`/`DecayDistributionPanel`/`DecayDelta` 等）。口语义「衰减」（ch1 信息衰减/ch4 注意力衰减）不落首注——ch1 兼有记忆遗忘「时间衰减」（技术义，已落首注）与上下文窗口「信息衰减」（口语义）。

**16. 溢出** — 标准：溢出（overflow）✅ B170 已统一

→ B170 已统一（正文 0 处替换 + 首注 6 章）：正文英文 `overflow` 仅代码符号（`simulate_overflow()`/`overflow_occurred`/`overflow_triggered`/`OverflowSimResult`/mermaid `OVERFLOW` 节点/`context_overflow_strategy` 等），保留原样；首次英文括号「溢出（overflow）」技术义 6 章（ch1 溢出处理 · ch2 上下文溢出策略 · ch3 输出溢出 · ch4 是否会溢出 · ch5 溢出截断 · ch7 上下文溢出）。ch6/ch8 无 prose「溢出」（仅表格/元数据字段），不落首注。

**17. 缓存** — 标准：缓存（cache）✅ B170 已统一

→ B170 已统一（正文 0 处替换 + 首注 6 章）：正文英文 `cache` 仅代码符号（`FactCache`/`EmbeddingCache`/`cache.py`/`record_cache_hit()`/`cache_hit_ratio`/`vec_cache`/mermaid `CACHE` 节点等），保留原样；首次英文括号「缓存（cache）」技术义 6 章（ch1 缓存系统提示词 · ch2 缓存返回 · ch3 缓存为计划模板 · ch4 缓存复用 · ch7 缓存命中率 · ch8 缓存引擎）。技术专名保留（`KV cache`/`Key-Value Cache`/`Memcached`/`Prompt Caching`/`Context Caching`）。ch5 无 GlassCortex「缓存」prose（全为 Prompt Caching 专名）、ch6 无「缓存」，不落首注。

### 🟢 基本一致

**18. 上下文窗口** — 标准：上下文窗口（context window）✅ B170 已统一

→ B170 已统一（正文 0 处替换 + 首注 4 章）：正文英文 `context window` 仅代码符号（`context_window_size`/`ContextWindowPanel`），保留原样；ch1:16 已预置「上下文窗口（Context Window）」首注。首次英文括号「上下文窗口（context window）」技术义 4 章（ch2 塞进上下文窗口 · ch3 挤出上下文窗口 · ch4 溢出上下文窗口 · ch5 案板=上下文窗口）。ch6/ch7/ch8 无 prose「上下文窗口」（仅表格/元数据字段），不落首注。

**19. 预算** — 标准：预算（budget）✅ B170 已统一

→ B170 已统一（正文 1 处替换 + 首注 6 章）：正文英文 `budget` 仅 ch3:2445「Token budget」→「Token 预算」1 处；其余代码符号（`output_budget`/`budget_remaining`/`BudgetAllocator`/`context_budget_*`/`latency_budget_ms`/mermaid `BUDGET` 节点）保留原样。首次英文括号「预算（budget）」技术义 6 章（ch1 动态窗口预算 · ch2 延迟预算 · ch3 Token 预算 · ch4 做预算 · ch5 Token 预算分配器 · ch7 上下文预算降级）。技术专名保留（`Budget-Constrained Retrieval`）。ch6/ch8 无 prose「预算」（仅元数据字段），不落首注。

**20. 成本 / 定价** — 标准：成本（cost）/ 定价（pricing）✅ B170 已统一

→ B170 已统一（正文 0 处替换 + 首注 8+3 章）：正文英文 `cost`/`pricing` 仅代码符号（`TokenCostBadge`/`total_cost`/`CostWaterfallPanel`/`costInCents`/JSON 键 `"pricing"`/mermaid `COST` 节点），保留原样。首次英文括号「成本（cost）」技术义 8 章（全）、「定价（pricing）」3 章（ch4 定价配置 · ch7 定价配置化 · ch8 DeepSeek 定价）。语义区分（成本=实际花费 cost vs 定价=单位价格表 pricing）见 §三。

---

## 三、语义区分（不统一，须保留两词）

> 下列概念中文里各有两词，语义不同，**不做合并**。统一动作仅针对英文变体译回中文。

| 概念对 | 区分 |
|--------|------|
| **计划 vs 规划** | 计划 = plan（具体执行计划）；规划 = planning（任务规划的过程/能力）。ch3 章节名「任务规划」即 planning 义。 |
| **召回 vs 检索** | 召回 = recall（从长期记忆取回）；检索 = retrieval（从外部文档库查询，Phase 70 RAG）。二者是不同子系统。 |
| **向量 vs 嵌入** | 嵌入 = embedding（把对象映射为向量）；向量 = vector（数学对象）。嵌入产出的结果是向量，但「向量」可指任意向量。 |
| **成本 vs 定价** | 成本 = cost（实际花费）；定价 = pricing（单位价格表）。 |

---

## 四、修复优先级建议

| 优先级 | 术语 | 依据 |
|:---:|------|------|
| 🔴 第一梯队 | 固化 · 三元组 · Token · 计划/规划 · 召回 | 三套叫法/大规模混用，用户最易感知 |
| 🟠 第二梯队 | 检索 · 嵌入 · 向量 · 遗忘 · 事实 · 情节 · 意图 · 反思 · 相似度 · 衰减 · 溢出 · 缓存 | 中英混用 |
| 🟢 收尾 | 上下文窗口 · 预算 · 成本/定价 | 零星英文 |

> 重灾区章节：**ch2（记忆系统，5284 行）** 覆盖 1/2/5/7/8/9/10/14/15 共 9 个术语的混用，建议独立分批。
