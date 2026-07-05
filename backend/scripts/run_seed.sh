#!/usr/bin/env bash
# Inserts synthetic (non-real) patient devices, measurements, symptoms,
# and risk scores. Safe for staging/demo use — see
# app/sql/seeds/seed_synthetic_landing_data.sql for exactly what it
# inserts. Not idempotent: re-running against a database that already
# has these labels duplicates them.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${DATABASE_URL:?DATABASE_URL must be set}"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f app/sql/seeds/seed_synthetic_landing_data.sql

echo "Synthetic seed complete."
