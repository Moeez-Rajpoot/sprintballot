#!/usr/bin/env bash
# Stop everything that dev-up.sh started (front end, back end, Hardhat node). Postgres is left running.
set -uo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

for name in frontend backend hardhat; do
  stop_bg "$name"
done
say "stopped. (Postgres on port $PGPORT is left running.)"
