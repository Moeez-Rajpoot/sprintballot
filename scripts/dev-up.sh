#!/usr/bin/env bash
# Start the whole SprintBallot prototype for local use or for the end-to-end test.
#   Postgres (port 5433) -> Hardhat node (8545) -> contract deploy -> back end (4000) -> front end (3000)
# Safe to run twice: anything that is already running is left alone.
# Options (environment): FRONTEND_MODE=dev (default) or prod (next build + next start).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

FRONTEND_MODE="${FRONTEND_MODE:-dev}"
FRONTEND_DIR="${FRONTEND_DIR:-$ROOT/frontend}"   # normally the frontend/ folder
DATABASE_URL="${DATABASE_URL:-postgres://sprintballot@localhost:${PGPORT}/sprintballot}"

# Install packages only where node_modules is missing (never at the repository root).
ensure_deps() {
  local dir="$ROOT/$1"
  [ -f "$dir/package.json" ] || { say "ERROR: $1/package.json is missing"; exit 1; }
  if [ ! -d "$dir/node_modules" ]; then
    say "installing packages in $1/ ..."
    (cd "$dir" && npm install --no-audit --no-fund >"$RUN/install-$1.log" 2>&1)
  fi
}

# 1. Postgres -------------------------------------------------------------
if "$PG_BIN/pg_isready" -q -h localhost -p "$PGPORT"; then
  say "Postgres is already running on port $PGPORT"
else
  say "starting Postgres on port $PGPORT"
  start_cmd="$PG_BIN/pg_ctl -D ${PGDATA:-/var/pgdata/sprintballot} -o '-p $PGPORT -k /tmp' -l /var/pgdata/pg.log start"
  if [ "$(id -u)" = "0" ]; then su postgres -c "$start_cmd" >/dev/null; else eval "$start_cmd" >/dev/null; fi
  wait_for "Postgres" 30 "$PG_BIN/pg_isready" -q -h localhost -p "$PGPORT"
fi

# 2. Packages -------------------------------------------------------------
# logic must be built first: the back end and front end install it from ../logic.
ensure_deps logic
[ -f "$ROOT/logic/dist/index.js" ] || (cd "$ROOT/logic" && npm run build >"$RUN/build-logic.log" 2>&1)
ensure_deps contracts
ensure_deps backend
ensure_deps frontend

# 3. Hardhat node ---------------------------------------------------------
if rpc_ok; then
  say "a Hardhat node already answers on $RPC_URL"
else
  say "starting the Hardhat node"
  start_bg hardhat "$ROOT/contracts" npm run node
  wait_for "the Hardhat node" 60 rpc_ok
fi

# 4. Deploy the contract (only if the saved address has no code on this chain) ------
deployed_ok() {
  local file="$ROOT/contracts/deployments/localhost.json"
  [ -f "$file" ] || return 1
  local addr; addr="$(node -e "console.log(JSON.parse(require('fs').readFileSync('$file','utf8')).address)")"
  curl -s -m 3 -X POST -H 'content-type: application/json' \
    --data "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"eth_getCode\",\"params\":[\"$addr\",\"latest\"]}" "$RPC_URL" \
    | grep -qv '"result":"0x"'
}
if deployed_ok; then
  say "the contract is already deployed (contracts/deployments/localhost.json)"
else
  say "deploying the contract"
  (cd "$ROOT/contracts" && npm run --silent deploy:local) | tee "$RUN/deploy.log"
  # A fresh chain starts counting proposal ids at 1 again. Proposals that the database linked to the old chain
  # would clash with the new ones, and they cannot exist on this chain anyway, so they are removed.
  stale="$(psql -qAt "$DATABASE_URL" -c "DELETE FROM proposals WHERE onchain_id IS NOT NULL RETURNING 1" 2>/dev/null | wc -l || true)"
  if [ "${stale:-0}" -gt 0 ]; then
    say "NOTE: removed $stale proposal(s) in the database that belonged to a previous chain"
  fi
fi

# 5. Back end: migrate, seed, start -----------------------------------------
# These settings are only for the back end. They are passed with `env` so they do not leak into the front end build.
BACKEND_ENV=(NODE_ENV=development DATABASE_URL="$DATABASE_URL" JWT_SECRET="${JWT_SECRET:-dev-secret-change-me}" PORT="$API_PORT" \
             FRONTEND_URL="$WEB_URL" RPC_URL="$RPC_URL" DEV_WALLET=true)
if pid_alive backend && http_ok "$API_URL/health"; then
  say "the back end is already running on port $API_PORT"
else
  say "preparing the database (migrate + seed)"
  (cd "$ROOT/backend" && env "${BACKEND_ENV[@]}" npm run --silent migrate && env "${BACKEND_ENV[@]}" npm run --silent seed) >"$RUN/seed.log" 2>&1 || { cat "$RUN/seed.log"; exit 1; }
  if http_ok "$API_URL/health"; then
    say "a back end already answers on port $API_PORT (not started by this script)"
  else
    say "starting the back end on port $API_PORT"
    start_bg backend "$ROOT/backend" env "${BACKEND_ENV[@]}" npm start
    wait_for "the back end" 60 http_ok "$API_URL/health"
  fi
fi

# 6. Front end ---------------------------------------------------------------
export NEXT_PUBLIC_API_URL="$API_URL"
if http_ok "$WEB_URL/login"; then
  say "a front end already answers on port $WEB_PORT"
else
  if [ "$FRONTEND_MODE" = "prod" ]; then
    say "building the front end (this takes a minute)"
    (cd "$FRONTEND_DIR" && npm run build >"$RUN/frontend-build.log" 2>&1) || { tail -30 "$RUN/frontend-build.log"; exit 1; }
    say "starting the front end (production build) on port $WEB_PORT"
    start_bg frontend "$FRONTEND_DIR" npm start -- -p "$WEB_PORT"
  else
    say "starting the front end (dev server) on port $WEB_PORT"
    start_bg frontend "$FRONTEND_DIR" npm run dev -- -p "$WEB_PORT"
  fi
  wait_for "the front end" 240 http_ok "$WEB_URL/login"
fi
# Warm up the main pages so the first browser visit is not slow (the dev server compiles on first use).
for page in login dashboard signup; do curl -s -o /dev/null -m 120 "$WEB_URL/$page" || true; done

say "ready."
say "  front end  $WEB_URL"
say "  back end   $API_URL"
say "  chain      $RPC_URL (chain id 31337)"
say "  logs and PIDs: $RUN"
say "  log in as moeez@example.com / Passw0rd!  (team: arjun, ridam, amrit, saeed @example.com, same password)"
