# Shared helpers for the dev scripts. Sourced by dev-up.sh and dev-down.sh, not run directly.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN="$ROOT/.run"
mkdir -p "$RUN"

RPC_URL="${RPC_URL:-http://127.0.0.1:8545}"
API_PORT="${API_PORT:-4000}"
WEB_PORT="${WEB_PORT:-3000}"
API_URL="http://localhost:${API_PORT}/api"
WEB_URL="http://localhost:${WEB_PORT}"
PGPORT="${PGPORT:-5433}"
PG_BIN="/usr/lib/postgresql/16/bin"

say() { printf '[sprintballot] %s\n' "$*"; }

# True when the process in the PID file is still running.
pid_alive() {
  local file="$RUN/$1.pid"
  [ -f "$file" ] && kill -0 "$(cat "$file")" 2>/dev/null
}

# True when the Hardhat node answers on the RPC URL with chain id 31337.
rpc_ok() {
  curl -s -m 2 -X POST -H 'content-type: application/json' \
    --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' "$RPC_URL" 2>/dev/null | grep -q '"0x7a69"'
}

# Wait until a command succeeds. Usage: wait_for "name" seconds command args...
wait_for() {
  local name="$1" seconds="$2"; shift 2
  local i=0
  while ! "$@" >/dev/null 2>&1; do
    i=$((i + 1))
    if [ "$i" -ge "$seconds" ]; then
      say "ERROR: $name did not become ready in ${seconds}s. See the logs in $RUN"
      return 1
    fi
    sleep 1
  done
}

http_ok() { [ "$(curl -s -o /dev/null -m 5 -w '%{http_code}' "$1")" = "200" ]; }

# Start a background process in its own process group. Usage: start_bg name dir command args...
start_bg() {
  local name="$1" dir="$2"; shift 2
  ( cd "$dir"; setsid nohup "$@" >"$RUN/$name.log" 2>&1 < /dev/null & echo $! >"$RUN/$name.pid" )
}

# Stop a process group started by start_bg.
stop_bg() {
  local name="$1" file="$RUN/$1.pid"
  [ -f "$file" ] || return 0
  local pid; pid="$(cat "$file")"
  if kill -0 "$pid" 2>/dev/null; then
    say "stopping $name (pid $pid)"
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    local i=0
    while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 15 ]; do sleep 1; i=$((i + 1)); done
    kill -KILL -- "-$pid" 2>/dev/null || true
  fi
  rm -f "$file"
}
