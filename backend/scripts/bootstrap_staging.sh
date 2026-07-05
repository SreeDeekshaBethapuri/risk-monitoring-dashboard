#!/usr/bin/env bash
# Convenience wrapper for a fresh staging database: migrations, then
# the synthetic seed, then both snapshot refreshes. Intended for a
# brand-new database only — see run_migrations.sh's note about
# re-running migrations against a database that already has them.
set -euo pipefail
cd "$(dirname "$0")"

./run_migrations.sh
./run_seed.sh
./refresh_landing.sh
./refresh_hover.sh

echo "Staging bootstrap complete."
