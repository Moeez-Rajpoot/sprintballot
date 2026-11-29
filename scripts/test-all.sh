#!/usr/bin/env bash
# Run every test of the project and write machine-readable results to docs/results/*.json.
# Then run `node scripts/report.mjs` (this script does it at the end) to build docs/TEST_RESULTS.md.
#
# Stages (a stage that fails does not stop the others):
#   packages  : each developer's own tests (logic, contracts, back end, front end) with coverage where available
#   levels    : our requirement tests (contract, logic), the API integration tests, the end-to-end test
# Options (environment): SKIP_E2E=1 skips the browser test. FRONTEND_MODE=dev|prod for the e2e run (default prod).
set -uo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

RESULTS="$ROOT/docs/results"
mkdir -p "$RESULTS"
# Old stage results are removed; mutation.json is kept.
find "$RESULTS" -maxdepth 1 -type f ! -name mutation.json -delete

# stage <name> <level> <label> <dir> <command...>: run, keep the log, write the summary.
stage() {
  local name="$1" level="$2" label="$3" dir="$4"; shift 4
  say "== $label"
  ( cd "$dir" && "$@" ) >"$RESULTS/$name.log" 2>&1
  local code=$?
  node "$ROOT/scripts/parse-log.mjs" "$name" "$level" "$label" "$code"
}

# --- Each package's own tests ---
# If a package has no node_modules the stage is recorded as failed (it did not run), never skipped silently.
package_stage() { # name label dir command...
  local name="$1" label="$2" dir="$3"; shift 3
  if [ -d "$dir/node_modules" ]; then
    stage "$name" package "$label" "$dir" "$@"
  else
    stage "$name" package "$label" "$ROOT" bash -c "echo 'node_modules is missing in $dir: run scripts/install.sh'; exit 1"
  fi
}
package_stage logic-tests     "Logic package tests"          "$ROOT/logic"     npm run coverage
package_stage contracts-tests "Smart contract package tests" "$ROOT/contracts" npm run coverage
package_stage backend-tests   "Back end package tests"       "$ROOT/backend"   npm test
package_stage frontend-tests  "Front end package tests"      "$ROOT/frontend"  npm test

# --- Our requirement and integration tests ---
[ -d "$ROOT/tests/node_modules" ] || (cd "$ROOT/tests" && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --no-audit --no-fund >"$RUN/install-tests.log" 2>&1)
T="$ROOT/tests"
vitest_stage() { # name level label config
  stage "$1" "$2" "$3" "$T" npx vitest run --config "$4" --reporter=default --reporter=json --outputFile.json="$RESULTS/$1.raw.json"
}
( cd "$ROOT/contracts" && npm run --silent compile >/dev/null 2>&1 ) || true
vitest_stage req-contract  requirement "Contract requirement tests (black box)" vitest.contract.config.ts
vitest_stage req-logic     requirement "Logic requirement tests"                vitest.logic.config.ts
vitest_stage api           integration "API integration tests"                  vitest.api.config.ts

# --- End-to-end test in a real browser ---
# The browser test gets its own database (sprintballot_e2e, wiped and seeded here) so that leftovers from
# manual demos cannot disturb it. If something else already uses port 3000 or 4000, the stage fails clearly.
if [ "${SKIP_E2E:-0}" != "1" ]; then
  say "starting the whole system for the end-to-end test"
  bash "$ROOT/scripts/dev-down.sh" >/dev/null 2>&1
  export DATABASE_URL="postgres://sprintballot@localhost:${PGPORT}/sprintballot_e2e"
  if http_ok "$API_URL/health" || http_ok "$WEB_URL/login"; then
    echo "Port $API_PORT or $WEB_PORT is already in use by a process this script did not start. Stop it and run again." >"$RESULTS/e2e-setup.log"
    false
  else
    { bash "$ROOT/scripts/reset-db.sh" sprintballot_e2e && FRONTEND_MODE="${FRONTEND_MODE:-prod}" bash "$ROOT/scripts/dev-up.sh"; } >"$RESULTS/e2e-setup.log" 2>&1
  fi
  if [ $? -eq 0 ]; then
    stage e2e e2e "End-to-end browser tests" "$T" env PLAYWRIGHT_JSON_OUTPUT_NAME="$RESULTS/e2e.raw.json" npx playwright test --reporter=list,json
  else
    cp "$RESULTS/e2e-setup.log" "$RESULTS/e2e.log"
    node "$ROOT/scripts/parse-log.mjs" e2e e2e "End-to-end browser tests" 1
  fi
  bash "$ROOT/scripts/dev-down.sh"
fi

rm -f "$RESULTS"/*.raw.json.tmp
node "$ROOT/scripts/report.mjs"
