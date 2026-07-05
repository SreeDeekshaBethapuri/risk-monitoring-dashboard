#!/usr/bin/env bash
# Recomputes derived.dashboard_landing_snapshot for every patient/window.
# Idempotent (upserts) — safe to re-run any time, e.g. on a schedule.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${DATABASE_URL:?DATABASE_URL must be set}"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f app/sql/refresh/refresh_dashboard_landing_snapshot.sql

echo "Landing snapshot refresh complete."
