#!/usr/bin/env bash
# Drop and re-create a database, then apply the migrations and the demo seed.
# Usage: scripts/reset-db.sh [database-name]      (default: sprintballot_e2e)
# Never touches the development database `sprintballot` unless you name it.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

DB="${1:-sprintballot_e2e}"
case "$DB" in
  *[!a-zA-Z0-9_]*) say "ERROR: bad database name"; exit 1 ;;
esac
ADMIN="postgres://sprintballot@localhost:${PGPORT}/postgres"

say "resetting database $DB"
psql -q "$ADMIN" -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" -c "CREATE DATABASE $DB"
(cd "$ROOT/backend" && DATABASE_URL="postgres://sprintballot@localhost:${PGPORT}/$DB" npm run --silent migrate && \
  DATABASE_URL="postgres://sprintballot@localhost:${PGPORT}/$DB" npm run --silent seed) >"$RUN/reset-db.log" 2>&1 \
  || { cat "$RUN/reset-db.log"; exit 1; }
say "database $DB is ready (migrated and seeded)"
