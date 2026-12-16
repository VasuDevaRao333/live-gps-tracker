#!/usr/bin/env bash
set -Eeuo pipefail

# Location Tracker + Cloudflare Quick Tunnel launcher
# Usage: ./start-tunnel.sh
# Stop both processes with Ctrl+C.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
RED='\033[0;31m'
MAGENTA='\033[0;35m'
BOLD='\033[1m'
DIM='\033[2m'
RESET='\033[0m'

info()    { printf "${CYAN}◆${RESET} %s\n" "$*"; }
success() { printf "${GREEN}✔${RESET} %s\n" "$*"; }
warn()    { printf "${YELLOW}!${RESET} %s\n" "$*"; }
fail()    { printf "${RED}✖${RESET} %s\n" "$*" >&2; }

clear 2>/dev/null || true
printf "${CYAN}${BOLD}"
cat <<'BANNER'
  ╔══════════════════════════════════════════════════════════╗
  ║                 LOCATION TRACKER                         ║
  ║             CLOUDFLARE QUICK TUNNEL                       ║
  ╚══════════════════════════════════════════════════════════╝
BANNER
printf "${RESET}\n"

command -v node >/dev/null 2>&1 || {
  fail "Node.js is not installed. Install Node.js 18+ first."
  exit 1
}
command -v npm >/dev/null 2>&1 || {
  fail "npm was not found. Install Node.js with npm."
  exit 1
}
command -v cloudflared >/dev/null 2>&1 || {
  fail "cloudflared is not installed or is not in PATH."
  printf "Install guide: ${CYAN}https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64.deb/${RESET}\n"
  exit 1
}

if [[ ! -d node_modules ]]; then
  info "Installing Node.js dependencies..."
  npm install
fi

PORT="${PORT:-3000}"
SERVER_LOG="${ROOT_DIR}/server-output.log"
TUNNEL_LOG="${ROOT_DIR}/cloudflared-output.log"

cleanup() {
  printf "\n"
  warn "Stopping local server and Cloudflare tunnel..."
  [[ -n "${TUNNEL_PID:-}" ]] && kill "$TUNNEL_PID" 2>/dev/null || true
  [[ -n "${SERVER_PID:-}" ]] && kill "$SERVER_PID" 2>/dev/null || true
  success "All processes stopped."
}
trap cleanup EXIT INT TERM

info "Starting backend on port ${PORT}..."
PORT="$PORT" npm start >"$SERVER_LOG" 2>&1 &
SERVER_PID=$!

# Wait until the local API is ready before opening the tunnel.
READY=0
for _ in {1..30}; do
  if command -v curl >/dev/null 2>&1 && curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
    READY=1
    break
  fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    fail "Backend stopped unexpectedly. See server-output.log"
    tail -n 40 "$SERVER_LOG" || true
    exit 1
  fi
  sleep 1
done

if [[ "$READY" -ne 1 ]]; then
  fail "Backend did not become ready. See server-output.log"
  tail -n 40 "$SERVER_LOG" || true
  exit 1
fi
success "Backend is responding at http://localhost:${PORT}"

info "Starting Cloudflare Quick Tunnel..."
cloudflared tunnel --url "http://127.0.0.1:${PORT}" --no-autoupdate >"$TUNNEL_LOG" 2>&1 &
TUNNEL_PID=$!

printf "\n${MAGENTA}${BOLD}Waiting for your public HTTPS address...${RESET}\n"
TUNNEL_URL=""
for _ in {1..45}; do
  if [[ -f "$TUNNEL_LOG" ]]; then
    TUNNEL_URL="$(grep -Eo 'https://[a-zA-Z0-9.-]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -n 1 || true)"
  fi
  if [[ -n "$TUNNEL_URL" ]]; then break; fi
  if ! kill -0 "$TUNNEL_PID" 2>/dev/null; then
    fail "cloudflared exited. See cloudflared-output.log"
    tail -n 40 "$TUNNEL_LOG" || true
    exit 1
  fi
  sleep 1
done

if [[ -n "$TUNNEL_URL" ]]; then
  printf "\n${GREEN}${BOLD}  PUBLIC WEBSITE: %s${RESET}\n\n" "$TUNNEL_URL"
  success "Share this HTTPS address only with people you trust."
  info "Local server logs: ${DIM}${SERVER_LOG}${RESET}"
  info "Tunnel logs:       ${DIM}${TUNNEL_LOG}${RESET}"
else
  warn "Tunnel URL not detected yet. Follow the cloudflared output below:"
  tail -n 25 "$TUNNEL_LOG" || true
fi

printf "\n${YELLOW}Press Ctrl+C to stop the server and tunnel.${RESET}\n\n"

# Keep the launcher alive and show tunnel output.
tail -n 0 -F "$TUNNEL_LOG" &
TAIL_PID=$!
wait "$TUNNEL_PID" || true
kill "$TAIL_PID" 2>/dev/null || true
