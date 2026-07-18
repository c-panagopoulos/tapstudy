#!/bin/bash
set -euo pipefail

PG_BIN=$(dirname "$(find /usr/lib/postgresql -maxdepth 3 -name initdb | head -1)")
PATH="$PG_BIN:$PATH"
export PATH

PGDATA=${PGDATA:-/var/lib/postgresql/data}
POSTGRES_USER=${POSTGRES_USER:-tapstudy}
POSTGRES_PASSWORD=${POSTGRES_PASSWORD:-tapstudy}
POSTGRES_DB=${POSTGRES_DB:-studySession}

mkdir -p "$PGDATA"
chown -R postgres:postgres "$PGDATA"

if [ ! -s "$PGDATA/PG_VERSION" ]; then
  echo "[entrypoint] Initializing Postgres data directory at $PGDATA"
  su -s /bin/bash postgres -c "initdb -D '$PGDATA' --auth=trust --username=postgres" >/dev/null

  su -s /bin/bash postgres -c "pg_ctl -D '$PGDATA' -w start -o '-c listen_addresses=localhost'" >/dev/null
  su -s /bin/bash postgres -c "psql -v ON_ERROR_STOP=1 --command \"CREATE USER \\\"$POSTGRES_USER\\\" WITH SUPERUSER PASSWORD '$POSTGRES_PASSWORD';\""
  su -s /bin/bash postgres -c "createdb -O '$POSTGRES_USER' '$POSTGRES_DB'"
  su -s /bin/bash postgres -c "psql -v ON_ERROR_STOP=1 -d '$POSTGRES_DB' -f /app/db/schema.sql"
  su -s /bin/bash postgres -c "pg_ctl -D '$PGDATA' -m fast -w stop" >/dev/null
fi

echo "[entrypoint] Starting Postgres"
su -s /bin/bash postgres -c "pg_ctl -D '$PGDATA' -w start -o '-c listen_addresses=localhost'"

export DATABASE_URL="postgresql://$POSTGRES_USER:$POSTGRES_PASSWORD@localhost:5432/$POSTGRES_DB"
export DAILY_GOAL_MINUTES=${DAILY_GOAL_MINUTES:-120}
export DAILY_MINIMUM_MINUTES=${DAILY_MINIMUM_MINUTES:-20}

echo "[entrypoint] Starting backend"
(cd /app/backend && exec node index.js) &
BACKEND_PID=$!

echo "[entrypoint] Starting nginx"
nginx -g "daemon off;" &
NGINX_PID=$!

# Pulls the configured model over Ollama's HTTP API (no `docker exec`
# needed — `docker compose up -d` alone is enough for a first run) and then
# nudges it into memory, in the background, instead of making the first
# real user wait for either. Retries because the ollama container may still
# be starting when we get here; a slow/first-time pull itself isn't retried
# mid-download, the request just blocks until Ollama finishes or errors,
# since stream:false waits for the whole response. Uses node's built-in
# fetch instead of curl so we don't need to install anything extra.
(
  for i in $(seq 1 30); do
    node -e '
fetch("http://ollama:11434/api/pull", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name: process.env.OLLAMA_MODEL || "qwen2.5:1.5b", stream: false })
}).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))
' && { echo "[entrypoint] Ollama model pull complete"; break; }
    echo "[entrypoint] Ollama not ready yet, retrying pull..."
    sleep 2
  done

  for i in $(seq 1 30); do
    node -e '
fetch("http://ollama:11434/api/generate", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ model: process.env.OLLAMA_MODEL || "qwen2.5:1.5b", prompt: "hi", stream: false })
}).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))
' && { echo "[entrypoint] Ollama warmup complete"; break; }
    sleep 2
  done
) &

shutdown() {
  echo "[entrypoint] Shutting down"
  kill "$NGINX_PID" "$BACKEND_PID" 2>/dev/null || true
  su -s /bin/bash postgres -c "pg_ctl -D '$PGDATA' -m fast stop" 2>/dev/null || true
  exit 0
}
trap shutdown SIGTERM SIGINT

wait -n "$BACKEND_PID" "$NGINX_PID"
shutdown
