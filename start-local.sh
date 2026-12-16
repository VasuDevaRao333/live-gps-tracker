#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Node.js 18+ and npm are required." >&2
  exit 1
fi

NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
if (( NODE_MAJOR < 18 )); then
  echo "Node.js 18 or newer is required. Found: $(node --version)" >&2
  exit 1
fi

PORT="${PORT:-3000}"
if [[ ! "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then
  echo "PORT must be a number between 1 and 65535." >&2
  exit 1
fi

if [[ ! -f package.json ]]; then
  echo "package.json is missing from: $ROOT_DIR" >&2
  exit 1
fi

if [[ ! -d node_modules ]]; then
  echo "Installing dependencies..."
  npm install
fi

printf '\033[0;36m╔══════════════════════════════════════════════╗\n║          LOCATION TRACKER • LOCAL            ║\n╚══════════════════════════════════════════════╝\033[0m\n'
echo "Starting server on http://localhost:${PORT}"
PORT="$PORT" npm start
