#!/usr/bin/env bash
# Start Docs Organizer locally: Postgres + migrate/seed + API + web UI.
# Usage:
#   ./scripts/start-local.sh
#   ./scripts/start-local.sh --skip-install
#   ./scripts/start-local.sh --stop
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

SKIP_INSTALL=0
STOP_ONLY=0

for arg in "$@"; do
  case "$arg" in
    --skip-install) SKIP_INSTALL=1 ;;
    --stop) STOP_ONLY=1 ;;
    -h|--help)
      cat <<'EOF'
Start Docs Organizer for local development.

  ./scripts/start-local.sh              Start Postgres, migrate, API, and web
  ./scripts/start-local.sh --skip-install
  ./scripts/start-local.sh --stop       Stop local Postgres (and any leftover PIDs)

UI:  http://localhost:5173
API: http://localhost:3000/api/health
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (try --help)" >&2
      exit 1
      ;;
  esac
done

need() {
  command -v "$1" >/dev/null || {
    echo "Missing required command: $1" >&2
    exit 1
  }
}

compose() {
  if docker compose version >/dev/null 2>&1; then
    docker compose "$@"
  else
    docker-compose "$@"
  fi
}

PID_DIR="$ROOT/.local-dev"
API_PID_FILE="$PID_DIR/api.pid"
WEB_PID_FILE="$PID_DIR/web.pid"

kill_tree() {
  local pid="$1"
  if [[ -z "$pid" ]] || ! kill -0 "$pid" 2>/dev/null; then
    return 0
  fi
  local children
  children="$(pgrep -P "$pid" 2>/dev/null || true)"
  for child in $children; do
    kill_tree "$child"
  done
  kill "$pid" 2>/dev/null || true
}

stop_dev_processes() {
  for file in "$API_PID_FILE" "$WEB_PID_FILE"; do
    if [[ -f "$file" ]]; then
      pid="$(cat "$file" 2>/dev/null || true)"
      if [[ -n "${pid:-}" ]]; then
        echo "==> Stopping PID $pid ($file)"
        kill_tree "$pid"
        wait "$pid" 2>/dev/null || true
      fi
      rm -f "$file"
    fi
  done
}

if [[ "$STOP_ONLY" -eq 1 ]]; then
  need docker
  stop_dev_processes
  echo "==> Stopping Postgres"
  compose stop postgres >/dev/null 2>&1 || true
  echo "Stopped."
  exit 0
fi

need node
need npm
need docker

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [[ "$NODE_MAJOR" -lt 22 ]]; then
  echo "Node.js 22+ required (found $(node -v))" >&2
  exit 1
fi

if [[ ! -f .env ]]; then
  echo "==> Creating .env from .env.example"
  cp .env.example .env
fi

mkdir -p "$PID_DIR" data/uploads data/ocr-tmp

echo "==> Starting Postgres"
compose up -d postgres

echo "==> Waiting for Postgres"
for _ in $(seq 1 60); do
  if compose exec -T postgres pg_isready -U docs -d docs_organizer >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
if ! compose exec -T postgres pg_isready -U docs -d docs_organizer >/dev/null 2>&1; then
  echo "Postgres did not become ready in time." >&2
  exit 1
fi

if git rev-parse --git-dir >/dev/null 2>&1; then
  BRANCH="$(git rev-parse --abbrev-ref HEAD)"
  echo "==> Source: branch $BRANCH @ $(git log -1 --format='%h %s')"
  if git fetch -q origin "$BRANCH" 2>/dev/null; then
    BEHIND="$(git rev-list --count "HEAD..origin/$BRANCH" 2>/dev/null || echo 0)"
    if [[ "$BEHIND" -gt 0 ]]; then
      echo "    WARNING: $BEHIND commit(s) behind origin/$BRANCH — run 'git pull' to get the latest code."
    fi
  fi
fi

# An API container from `docker compose up` runs an old image on :3000 and
# shadows the dev server.
if compose ps --status running --services 2>/dev/null | grep -qx api; then
  echo "==> Stopping Docker 'api' container (it serves a prebuilt image, not your source)"
  compose stop api
fi

stop_dev_processes

for port in 3000 5173; do
  if command -v lsof >/dev/null && lsof -ti "tcp:$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port $port is already in use by:" >&2
    lsof -i "tcp:$port" -sTCP:LISTEN >&2 || true
    echo "Stop that process and rerun." >&2
    exit 1
  fi
done

if [[ "$SKIP_INSTALL" -eq 0 ]]; then
  echo "==> npm install"
  npm install
fi

echo "==> Cleaning previous build output"
rm -rf packages/shared/dist apps/api/dist apps/web/dist apps/web/node_modules/.vite

echo "==> Building shared package"
npm run build -w @docs-organizer/shared

echo "==> Migrating + seeding database"
npm run db:migrate

cleanup() {
  echo ""
  echo "==> Shutting down API and web (Postgres stays up; run with --stop to halt it)"
  stop_dev_processes
}
trap cleanup EXIT INT TERM

echo "==> Starting API (http://localhost:3000)"
npm run dev:api &
echo $! >"$API_PID_FILE"

echo "==> Starting web (http://localhost:5173)"
npm run dev:web &
echo $! >"$WEB_PID_FILE"

echo ""
echo "Docs Organizer is starting."
echo "  UI:     http://localhost:5173"
echo "  API:    http://localhost:3000"
echo "  Health: http://localhost:3000/api/health"
echo "  Login:  admin@admin.com / admin  (local office admin)"
echo ""
echo "Press Ctrl+C to stop API and web."
echo "Postgres keeps running — stop it with: ./scripts/start-local.sh --stop"
echo ""

wait
