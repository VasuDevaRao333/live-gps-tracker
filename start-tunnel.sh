#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

CYAN=$'\033[0;36m'
GREEN=$'\033[0;32m'
YELLOW=$'\033[0;33m'
RED=$'\033[0;31m'
BOLD=$'\033[1m'
RESET=$'\033[0m'

info()    { printf '%s◆%s %s\n' "$CYAN" "$RESET" "$*"; }
success() { printf '%s✔%s %s\n' "$GREEN" "$RESET" "$*"; }
warn()    { printf '%s!%s %s\n' "$YELLOW" "$RESET" "$*"; }
fail()    { printf '%s✖%s %s\n' "$RED" "$RESET" "$*" >&2; }

for cmd in node npm cloudflared; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    fail "$cmd is not installed or is not in PATH."
    [[ "$cmd" != cloudflared ]] || echo "Install: https://github.com/cloudflare/cloudflared/releases"
    exit 1
  fi
done

NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
if (( NODE_MAJOR < 18 )); then
  fail "Node.js 18 or newer is required. Found: $(node --version)"
  exit 1
fi

PORT="${PORT:-3000}"
if [[ ! "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then
  fail "PORT must be a number between 1 and 65535."
  exit 1
fi

if [[ ! -f package.json ]]; then
  fail "package.json is missing from $ROOT_DIR"
  exit 1
fi

if [[ ! -d node_modules ]]; then
  info "Installing dependencies..."
  npm install
fi

SERVER_LOG="$ROOT_DIR/server-output.log"
TUNNEL_LOG="$ROOT_DIR/cloudflared-output.log"
: > "$SERVER_LOG"
: > "$TUNNEL_LOG"

SERVER_PID=""
TUNNEL_PID=""
TAIL_PID=""
CLEANING=0

kill_tree() {
  local pid="${1:-}"
  [[ -n "$pid" ]] || return 0
  if kill -0 "$pid" 2>/dev/null; then
    if command -v pgrep >/dev/null 2>&1; then
      local child
      while read -r child; do
        [[ -n "$child" ]] && kill_tree "$child"
      done < <(pgrep -P "$pid" 2>/dev/null || true)
    fi
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
}

cleanup() {
  local status=$?
  (( CLEANING == 0 )) || return 0
  CLEANING=1
  trap - EXIT INT TERM
  printf '\n'
  warn "Stopping Cloudflare tunnel and local server..."
  kill_tree "$TAIL_PID"
  kill_tree "$TUNNEL_PID"
  kill_tree "$SERVER_PID"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

info "Starting backend on port $PORT..."
PORT="$PORT" npm start >"$SERVER_LOG" 2>&1 &
SERVER_PID=$!

backend_ready() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1
  else
    (echo >/dev/tcp/127.0.0.1/"$PORT") >/dev/null 2>&1
  fi
}

READY=0
for ((i=0; i<30; i++)); do
  if backend_ready; then READY=1; break; fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    fail "Backend exited during startup. Last server log lines:"
    tail -n 40 "$SERVER_LOG" || true
    exit 1
  fi
  sleep 1
done

if (( READY == 0 )); then
  fail "Backend did not become ready within 30 seconds."
  tail -n 40 "$SERVER_LOG" || true
  exit 1
fi
success "Backend is responding at http://localhost:${PORT}"

info "Starting Cloudflare Quick Tunnel..."
cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:${PORT}" >"$TUNNEL_LOG" 2>&1 &
TUNNEL_PID=$!

TUNNEL_URL=""
for ((i=0; i<60; i++)); do
  TUNNEL_URL="$(grep -Eo 'https://[[:alnum:].-]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -n 1 || true)"
  [[ -n "$TUNNEL_URL" ]] && break
  if ! kill -0 "$TUNNEL_PID" 2>/dev/null; then
    fail "cloudflared exited. Last tunnel log lines:"
    tail -n 40 "$TUNNEL_LOG" || true
    exit 1
  fi
  sleep 1
done

if [[ -n "$TUNNEL_URL" ]]; then
  printf '\n%s%sPUBLIC WEBSITE: %s%s\n\n' "$GREEN" "$BOLD" "$TUNNEL_URL" "$RESET"
  warn "This app currently has no login or API authentication. Do not share the URL with untrusted people."
else
  warn "The public URL was not detected yet. Check cloudflared-output.log."
  tail -n 30 "$TUNNEL_LOG" || true
fi

info "Logs: server-output.log and cloudflared-output.log"
info "Press Ctrl+C to stop both processes."

tail -n 0 -F "$TUNNEL_LOG" &
TAIL_PID=$!

# Monitor both processes; exit if either one stops unexpectedly.
while kill -0 "$TUNNEL_PID" 2>/dev/null; do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    fail "Backend stopped unexpectedly. Check server-output.log."
    tail -n 40 "$SERVER_LOG" || true
    exit 1
  fi
  sleep 1
done

fail "Cloudflare tunnel stopped unexpectedly. Check cloudflared-output.log."
tail -n 40 "$TUNNEL_LOG" || true
exit 1
