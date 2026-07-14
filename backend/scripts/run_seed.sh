#!/usr/bin/env bash
# Inserts synthetic (non-real) patient devices, measurements, symptoms,
# and risk scores. Safe for staging/demo use — see
# app/sql/seeds/seed_synthetic_landing_data.sql for exactly what it
# inserts. Not idempotent: re-running against a database that already
# has these labels duplicates them.
#
# Also tops up 24h/48h/72h graph density via
# seed_synthetic_patient_detail_density.sql, and populates the Patient
# Detail Signals tab's derived.vitalstream_signal_facts via
# seed_synthetic_vitalstream_signal_facts.sql, plus the Signals tab's
# Fitbit/Symptom/Behavioral signals via seed_synthetic_fitbit_signals.sql,
# seed_synthetic_symptom_signals.sql, and seed_synthetic_behavioral_signals.sql
# — all ARE idempotent (safe to re-run without duplicating rows; the
# vitalstream one requires migration 090 to have been applied first).
set -euo pipefail
cd "$(dirname "$0")/.."

: "${DATABASE_URL:?DATABASE_URL must be set}"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f app/sql/seeds/seed_synthetic_landing_data.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f app/sql/seeds/seed_synthetic_patient_detail_density.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f app/sql/seeds/seed_synthetic_vitalstream_signal_facts.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f app/sql/seeds/seed_synthetic_fitbit_signals.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f app/sql/seeds/seed_synthetic_symptom_signals.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f app/sql/seeds/seed_synthetic_behavioral_signals.sql

echo "Synthetic seed complete."
