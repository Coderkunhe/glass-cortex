# Cloudflare Tunnel 部署注意项（测试机 · 内网穿透）

> 面向：在测试机上负责实际部署的 Claude / 同学。
> 场景：旧服务器已停，改「测试机 git clone 代码 + Cloudflare Tunnel 内网穿透」，对外地址 `https://cortex.51todo.vip/`。
> 本文只讲 **Cloudflare 相关的坑**，通用部署流程见 `deploy/README.md`。
> 前提：测试机**能联网**（huggingface 可直连，embedding 模型首次启动自动下载，无离线模型问题）。

---

## 一、拓扑（二选一，推荐 A）

### 方案 A —— 子域名拆分（推荐，零 nginx、零改代码、SSE 直通）

| 域名 | 指向 | 说明 |
|------|------|------|
| `cortex.51todo.vip` | 前端 `localhost:3000` | Next.js |
| `api.cortex.51todo.vip` | 后端 `localhost:8000` | FastAPI/uvicorn |

cloudflared 配置（`config.yml`）：

```yaml
tunnel: <TUNNEL_ID>
credentials-file: /root/.cloudflared/<TUNNEL_ID>.json

ingress:
  - hostname: api.cortex.51todo.vip
    service: http://localhost:8000
  - hostname: cortex.51todo.vip
    service: http://localhost:3000
  - service: http_status:404
```

两个 hostname 需在 Cloudflare DNS 建 CNAME → `<TUNNEL_ID>.cfargotunnel.com`（cloudflared 可自动下发，或手动加）。

### 方案 B —— 单域名 + 本地 nginx（备选，测试机要装 nginx）

复用现成 `deploy/nginx.conf`（已配好 `/api` 剥离 + `proxy_buffering off` + 300s 超时），cloudflared 只指到 `localhost:80`。代价：多一个 nginx 组件。

---

## 二、前端构建（方案 A）

`NEXT_PUBLIC_API_URL` 是 **build-time 内联**变量，必须在 `npm run build` 前设好：

```bash
cd frontend
NEXT_PUBLIC_API_URL=https://api.cortex.51todo.vip npm install
NEXT_PUBLIC_API_URL=https://api.cortex.51todo.vip npm run build
npm start   # 监听 3000
```

- 测试机求稳用 `build + start`（生产模式）；临时调试才用 `npm run dev`（更慢，dev-only 开销）。
- 若改 API 地址，必须**重新 build**，改环境变量无效。

---

## 三、后端启动

```bash
cd <repo-root>
make setup                       # 建 venv + 装依赖 + pre-commit
PYTHONPATH=. ./venv/bin/uvicorn api.main:app --host 0.0.0.0 --port 8000
```

首次启动会从 huggingface 下载 embedding 模型 `all-MiniLM-L6-v2`（~90MB），`/health` 的 `embedding_model` 变 ok 即就绪。

---

## 四、关键环境变量（`.env`）

| 变量 | 值 | 说明 |
|------|-----|------|
| `GLASSCORTEX_API_KEY` | 一个简单值，如 `Coder@9527` | **后台登录「密码」就是这个值**（见下） |
| `CORS_ORIGINS` | `https://cortex.51todo.vip`（或保持默认 `*`） | 方案 A 跨域；默认 `*` + `allow_credentials=False` 也能跑 |
| `RATE_LIMIT_RPM` | 可选，不设即不限流 | 测试机可不设 |

### ⚠️ 后台「密码」= `GLASSCORTEX_API_KEY`

- 前端 `/admin` 登录框文案是「密码」，用户填的值就是后端 `GLASSCORTEX_API_KEY` 的值（前端调 `/admin/health` 服务端校验）。
- **不设 `GLASSCORTEX_API_KEY`** → 后端 fail-open，登录框填任意非空都能进（测试机可接受）。
- 设了 → 必须填对；且主人 Web UI 发 `/chat` 自动带 key（不算访客、正常落库），无 key 的访客聊天不落库（Phase 73 Batch 3 设计）。

---

## 五、Cloudflare 专属坑（重点）

### 1. SSE 流式聊天 —— 100s 超时 + 缓冲

- 后端 SSE 响应头已正确：`text/event-stream` + `Cache-Control: no-cache` + `Connection: keep-alive` + `X-Accel-Buffering: no`。
- **Cloudflare 有 100s 连接超时**（首字节 + 两次数据块间隔都算）。后端 `src/config.py:145` 的 `llm_timeout = 120.0` > 100s，意味着**单个回复若 >100s（推理模型首 token 慢 / 中间长时间停顿）会被 Cloudflare 掐断**。
- 处理：若实测超长回复被截断，把 `llm_timeout` 压到 ≤90s（给 Cloudflare 留缓冲）。多数聊天首 token <30s、连续流式，不触发。
- 若发现 token 卡住不吐、最后一次性涌出 → 是中间层缓冲（cloudflared 层基本不缓冲，Cloudflare edge 层对流式响应直通；若遇到，先确认前端走的是 SSE `chatStream` 而非非流式 `chat`）。

### 2. `/api` 前缀 —— cloudflared 不剥路径

- 后端路由是 `/chat`、`/health`、`/admin/health`，**没有** `/api` 前缀。
- cloudflared 的 `path:` 匹配**不会剥前缀**——配 `/api/*` → `:8000`，后端收到的是 `/api/chat`，会 404。
- 因此要么用**方案 A（子域名，无前缀，后端路由原样）**，要么方案 B 走 nginx 剥 `/api`。**不要**在 cloudflared 里直接配单域名 + `/api` 路径路由而不加任何剥前缀层。

---

## 六、验证清单（部署完逐条过）

1. `https://cortex.51todo.vip/` 打开前端，无 console error。
2. `https://api.cortex.51todo.vip/health` 返回 JSON，`overall_status` ok/warn。
3. `/admin` 登录：填 `GLASSCORTEX_API_KEY` 的值（或不设 key 时填任意值）能进面板。
4. `/chat` 发一条消息，**流式逐字吐出**（不是一次性涌出）——验证 SSE 通。
5. 超长回复（>60s 的复杂问题）不被 Cloudflare 100s 掐断。
6. `/learn` 页面正常加载（SSR 渲染 + mermaid）。

---

## 关联

- 通用部署：`deploy/README.md`
- 离线模型（本次不需要，留作参考）：`deploy/offline-model.md`
- 认证/访客语义：`docs/requirements-log.md` Phase 73 Batch 1-4
