#!/usr/bin/env bash
# Applies every migration in backend/app/sql/migrations/, in order.
# Safe to re-run against a database that already has some/all of them
# applied is NOT guaranteed for every file (some are ALTER TABLE ADD
# COLUMN, which fails on a second run) — this is meant for a fresh
# database or moving one forward, not a repeatable idempotent apply.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${DATABASE_URL:?DATABASE_URL must be set}"

for f in app/sql/migrations/*.sql; do
    echo "Applying $f"
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done

echo "Migrations complete."
