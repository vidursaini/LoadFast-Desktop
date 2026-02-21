#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UI_DIR="$ROOT_DIR/loadfast-ui-new"
RUN_DIR="$ROOT_DIR/.run"
PID_FILE="$RUN_DIR/tauri-dev.pid"
LOG_FILE="$RUN_DIR/tauri-dev.log"

mkdir -p "$RUN_DIR"

usage() {
  cat <<EOF
LoadFast desktop dev helper

Usage:
  ./scripts/dev-desktop.sh start [--background] [--no-daemon]
  ./scripts/dev-desktop.sh stop
  ./scripts/dev-desktop.sh restart [--background] [--no-daemon]
  ./scripts/dev-desktop.sh status

Notes:
  - "start" runs Tauri UI in dev mode (hot reload).
  - By default it also ensures the installed daemon is running.
  - Use --background to keep tauri dev running in background.
EOF
}

is_pid_running() {
  local pid="$1"
  if [[ -z "${pid:-}" ]]; then
    return 1
  fi
  kill -0 "$pid" >/dev/null 2>&1
}

is_daemon_running() {
  pgrep -f "/LoadFast.app/Contents/MacOS/loadfast daemon" >/dev/null 2>&1 || \
  pgrep -f "loadfast daemon" >/dev/null 2>&1
}

ensure_daemon() {
  if is_daemon_running; then
    echo "[LoadFast] Daemon already running."
    return 0
  fi

  if [[ -x "/Applications/LoadFast.app/Contents/MacOS/loadfast" ]]; then
    echo "[LoadFast] Starting installed daemon via /Applications/LoadFast.app..."
    open "/Applications/LoadFast.app" >/dev/null 2>&1 || true
    sleep 2
    if is_daemon_running; then
      echo "[LoadFast] Daemon started."
      return 0
    fi
  fi

  echo "[LoadFast] Warning: daemon not detected. You can still run UI hot reload, but expansion/runtime checks may fail."
}

start_tauri_foreground() {
  echo "[LoadFast] Starting Tauri dev UI (foreground) ..."
  cd "$UI_DIR"
  pnpm tauri dev
}

start_tauri_background() {
  if [[ -f "$PID_FILE" ]]; then
    local existing_pid
    existing_pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if is_pid_running "$existing_pid"; then
      echo "[LoadFast] Tauri dev already running (pid=$existing_pid)."
      echo "[LoadFast] Logs: $LOG_FILE"
      return 0
    fi
  fi

  echo "[LoadFast] Starting Tauri dev UI (background) ..."
  cd "$UI_DIR"
  nohup pnpm tauri dev >"$LOG_FILE" 2>&1 &
  local new_pid=$!
  echo "$new_pid" >"$PID_FILE"
  sleep 1
  if is_pid_running "$new_pid"; then
    echo "[LoadFast] Tauri dev started (pid=$new_pid)."
    echo "[LoadFast] Logs: $LOG_FILE"
  else
    echo "[LoadFast] Failed to start tauri dev. Check logs: $LOG_FILE"
    return 1
  fi
}

stop_tauri() {
  local stopped=0

  if [[ -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if is_pid_running "$pid"; then
      echo "[LoadFast] Stopping Tauri dev pid=$pid ..."
      kill "$pid" >/dev/null 2>&1 || true
      sleep 1
      if is_pid_running "$pid"; then
        kill -9 "$pid" >/dev/null 2>&1 || true
      fi
      stopped=1
    fi
    rm -f "$PID_FILE"
  fi

  # Extra cleanup in case PID file is stale.
  pkill -f "pnpm tauri dev" >/dev/null 2>&1 && stopped=1 || true

  if [[ "$stopped" -eq 1 ]]; then
    echo "[LoadFast] Tauri dev stopped."
  else
    echo "[LoadFast] No running tauri dev process found."
  fi
}

show_status() {
  echo "=== LoadFast Dev Status ==="
  if is_daemon_running; then
    echo "Daemon: running"
  else
    echo "Daemon: not running"
  fi

  if [[ -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if is_pid_running "$pid"; then
      echo "Tauri dev: running (pid=$pid)"
      echo "Log file: $LOG_FILE"
      return 0
    fi
  fi
  echo "Tauri dev: not running"
}

main() {
  local cmd="${1:-}"
  shift || true

  local background=false
  local no_daemon=false

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --background)
        background=true
        ;;
      --no-daemon)
        no_daemon=true
        ;;
      *)
        echo "Unknown option: $1"
        usage
        exit 1
        ;;
    esac
    shift
  done

  case "$cmd" in
    start)
      if [[ "$no_daemon" == false ]]; then
        ensure_daemon
      fi
      if [[ "$background" == true ]]; then
        start_tauri_background
      else
        start_tauri_foreground
      fi
      ;;
    stop)
      stop_tauri
      ;;
    restart)
      stop_tauri
      if [[ "$no_daemon" == false ]]; then
        ensure_daemon
      fi
      if [[ "$background" == true ]]; then
        start_tauri_background
      else
        start_tauri_foreground
      fi
      ;;
    status)
      show_status
      ;;
    *)
      usage
      exit 1
      ;;
  esac
}

main "$@"
