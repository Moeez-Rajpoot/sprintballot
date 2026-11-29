#!/usr/bin/env bash
# Install the packages of every component, one folder at a time (never at the repository root).
# Order matters: logic is built first because the back end and the front end install it from ../logic.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

step() { printf '[install] %s\n' "$*"; }

step "logic: install and build"
(cd "$ROOT/logic" && npm install --no-audit --no-fund && npm run build)

step "contracts: install and compile"
(cd "$ROOT/contracts" && npm install --no-audit --no-fund && npm run compile)

step "backend: install"
(cd "$ROOT/backend" && npm install --no-audit --no-fund)

step "frontend: install"
(cd "$ROOT/frontend" && npm install --no-audit --no-fund)

step "tests: install"
(cd "$ROOT/tests" && npm install --no-audit --no-fund)

step "done. Next: scripts/dev-up.sh"
