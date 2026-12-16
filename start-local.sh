#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Node.js 18+ and npm are required." >&2
  exit 1
fi
[[ -d node_modules ]] || npm install
printf '\033[0;36m╔══════════════════════════════════════════════╗\n║          LOCATION TRACKER • LOCAL            ║\n╚══════════════════════════════════════════════╝\033[0m\n'
exec npm start
