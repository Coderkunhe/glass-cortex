#!/usr/bin/env bash
# devctl.sh — GlassCortex 开发服务守护器（后台幂等启动 + 自动热重载）
#
# 用途：后台拉起 API(uvicorn --reload, 8000) + 前端(next dev HMR, 3000)，
#       改代码即热重载，关终端不中断。没启动就拉起，已启动则提示跳过（不重复启动）。
#
# 用法：
#   ./scripts/devctl.sh start   [all|api|frontend]   幂等启动（默认 all）
#   ./scripts/devctl.sh stop    [all|api|frontend]   停止服务
#   ./scripts/devctl.sh restart [all|api|frontend]   重启服务
#   ./scripts/devctl.sh status                        查看运行状态
#   ./scripts/devctl.sh logs    [api|frontend]        跟踪日志（tail -f）
#   make devctl                                       = start all
#
# 运行目录：data/run/*.pid · data/logs/*.log（data/ 已在 .gitignore）

set -euo pipefail

# ── 项目根 + 运行目录 ──────────────────────────────────────────
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

RUN_DIR="$ROOT/data/run"
LOG_DIR="$ROOT/data/logs"
API_PORT="${API_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"
API_PID_FILE="$RUN_DIR/api.pid"
FRONTEND_PID_FILE="$RUN_DIR/frontend.pid"
API_LOG="$LOG_DIR/api.log"
FRONTEND_LOG="$LOG_DIR/frontend.log"

# ── 环境变量（镜像 make api / make dev）────────────────────────
export PYTHONPATH="$ROOT"
export HF_HUB_OFFLINE=1
export OMP_NUM_THREADS=1
export MKL_NUM_THREADS=1
export OPENBLAS_NUM_THREADS=1

# ── 工具函数 ──────────────────────────────────────────────────
# 端口是否处于 LISTEN 状态（返回 0/1）
_port_listening() {
    lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
}

# PID 文件是否存在且进程存活（返回 0/1）
_pid_alive() {
    [ -f "$1" ] && kill -0 "$(cat "$1")" 2>/dev/null
}

# 按端口清理残留进程：先 SIGTERM，等待释放，仍占用则 SIGKILL
_kill_port() {
    local port="$1" pids i
    pids="$(lsof -ti :"$port" 2>/dev/null || true)"
    [ -z "$pids" ] && return 0
    kill $pids 2>/dev/null || true
    i=0
    while _port_listening "$port" && [ "$i" -lt 10 ]; do
        sleep 0.5
        i=$((i + 1))
    done
    if _port_listening "$port"; then
        pids="$(lsof -ti :"$port" 2>/dev/null || true)"
        [ -n "$pids" ] && kill -9 $pids 2>/dev/null || true
    fi
}

# ── 服务启停 ──────────────────────────────────────────────────
start_api() {
    mkdir -p "$RUN_DIR" "$LOG_DIR"
    if _port_listening "$API_PORT"; then
        local owner
        owner="$(lsof -ti :"$API_PORT" 2>/dev/null | head -n 1 || true)"
        echo "⚠️  API 已在运行（端口 $API_PORT · PID ${owner:-?}，--reload 热重载中）— 跳过"
        return 0
    fi
    rm -f "$API_PID_FILE"
    echo "🚀 启动 API — uvicorn api.main:app --reload (0.0.0.0:$API_PORT)"
    nohup ./venv/bin/uvicorn api.main:app --host 0.0.0.0 --port "$API_PORT" --reload \
        >>"$API_LOG" 2>&1 &
    echo "$!" >"$API_PID_FILE"
    echo "   PID $(cat "$API_PID_FILE") · 日志 $API_LOG · http://localhost:$API_PORT"
}

start_frontend() {
    mkdir -p "$RUN_DIR" "$LOG_DIR"
    if _port_listening "$FRONTEND_PORT"; then
        local owner
        owner="$(lsof -ti :"$FRONTEND_PORT" 2>/dev/null | head -n 1 || true)"
        echo "⚠️  前端已在运行（端口 $FRONTEND_PORT · PID ${owner:-?}，HMR 热重载中）— 跳过"
        return 0
    fi
    rm -f "$FRONTEND_PID_FILE"
    echo "🚀 启动前端 — next dev ($FRONTEND_PORT)"
    (cd "$ROOT/frontend" && exec nohup npm run dev) >>"$FRONTEND_LOG" 2>&1 &
    echo "$!" >"$FRONTEND_PID_FILE"
    echo "   PID $(cat "$FRONTEND_PID_FILE") · 日志 $FRONTEND_LOG · http://localhost:$FRONTEND_PORT"
}

stop_api() {
    echo "🛑 停止 API..."
    _pid_alive "$API_PID_FILE" && kill "$(cat "$API_PID_FILE")" 2>/dev/null || true
    _kill_port "$API_PORT"
    rm -f "$API_PID_FILE"
    echo "   API 已停止"
}

stop_frontend() {
    echo "🛑 停止前端..."
    _pid_alive "$FRONTEND_PID_FILE" && kill "$(cat "$FRONTEND_PID_FILE")" 2>/dev/null || true
    _kill_port "$FRONTEND_PORT"
    rm -f "$FRONTEND_PID_FILE"
    echo "   前端已停止"
}

# ── 子命令实现 ────────────────────────────────────────────────
_start() {
    case "${1:-all}" in
        all) start_api && start_frontend ;;
        api) start_api ;;
        frontend) start_frontend ;;
        *) usage && exit 1 ;;
    esac
}

_stop() {
    case "${1:-all}" in
        all) stop_api && stop_frontend ;;
        api) stop_api ;;
        frontend) stop_frontend ;;
        *) usage && exit 1 ;;
    esac
}

_restart() {
    case "${1:-all}" in
        all) stop_api && stop_frontend && start_api && start_frontend ;;
        api) stop_api && start_api ;;
        frontend) stop_frontend && start_frontend ;;
        *) usage && exit 1 ;;
    esac
}

_status_one() {
    local name="$1" port="$2" url="$3"
    if _port_listening "$port"; then
        local pid http
        pid="$(lsof -ti :"$port" 2>/dev/null | head -n 1 || true)"
        http="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$url" 2>/dev/null || echo n/a)"
        echo "✅ ${name} 运行中（PID ${pid:-?} · 端口 ${port} · HTTP ${http}）"
    else
        echo "❌ ${name} 未运行（端口 ${port}）"
    fi
}

_status() {
    echo "=== GlassCortex 开发服务状态 ==="
    _status_one "API    " "$API_PORT" "http://localhost:$API_PORT/health"
    _status_one "前端   " "$FRONTEND_PORT" "http://localhost:$FRONTEND_PORT"
}

_logs() {
    case "${1:-api}" in
        api) tail -f "$API_LOG" ;;
        frontend) tail -f "$FRONTEND_LOG" ;;
        *) usage && exit 1 ;;
    esac
}

usage() {
    cat <<'EOF'
GlassCortex 开发服务守护器 — 后台幂等启动 + 自动热重载

用法：
  ./scripts/devctl.sh start   [all|api|frontend]   幂等启动（默认 all，已在跑则跳过）
  ./scripts/devctl.sh stop    [all|api|frontend]   停止服务
  ./scripts/devctl.sh restart [all|api|frontend]   重启服务
  ./scripts/devctl.sh status                        查看运行状态
  ./scripts/devctl.sh logs    [api|frontend]        跟踪日志（tail -f）
  make devctl                                       = start all
EOF
}

# ── 主入口 ────────────────────────────────────────────────────
main() {
    local cmd="${1:-start}"
    shift || true
    case "$cmd" in
        start) _start "$@" ;;
        stop) _stop "$@" ;;
        restart) _restart "$@" ;;
        status) _status ;;
        logs) _logs "$@" ;;
        -h | --help | help) usage ;;
        *) echo "❌ 未知命令: $cmd" && usage && exit 1 ;;
    esac
}

main "$@"
