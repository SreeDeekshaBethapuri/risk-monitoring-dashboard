-- Synthetic dev/test data correction only. One-time (but safe to
-- re-run) fix for local/staging databases that were seeded before the
-- severity symptom scale was corrected from a 0-10 continuous value
-- to the intended 1-5 integer severity scale (see
-- seed_synthetic_landing_data.sql and seed_synthetic_symptom_signals.sql,
-- both updated alongside this script).
--
-- Approach: DELETE + regenerate, not an in-place numeric remap.
-- Deterministically rescaling old 0-10 values (e.g. ceil(old/2)) would
-- manufacture false precision — it would make it look like the
-- original synthetic reading actually meant something specific on a
-- 1-5 scale, when the value was always arbitrary random synthetic
-- data with no real signal behind it. Since this is 100% synthetic
-- (no real patient data, see docs/database_api_map.md), it's simpler
-- and more honest to regenerate fresh 1-5 integer scores than to
-- pretend a mapping from the old scale is meaningful. observed_at
-- timestamps (and therefore sampling cadence) are preserved exactly —
-- only symptom_score changes.
--
-- Scope: touches ONLY the 17 severity-scale symptom_key rows in
-- derived.symptom_facts. The 3 behavioral keys (medication_adherence,
-- smoking, alcohol — already binary 0/1, never on a 0-10 or 1-5
-- severity scale) are explicitly excluded and untouched. No other
-- table is touched. Never run this against a database containing real
-- patient data — there is none in this project (see
-- docs/database_api_map.md), and this script assumes that.
--
-- Safe to re-run: every run regenerates fresh random 1-5 integers for
-- the same (patient_device_id, symptom_key, observed_at) triples —
-- idempotent in the sense of "always leaves the table in a valid 1-5
-- state," not in the sense of producing identical values on repeat
-- runs (matches this repo's existing synthetic-seed philosophy: the
-- values were always arbitrary, only the shape/scale matters).

BEGIN;

CREATE TEMP TABLE _severity_symptom_backup AS
SELECT patient_device_id, symptom_key, observed_at
FROM derived.symptom_facts
WHERE symptom_key NOT IN ('medication_adherence', 'smoking', 'alcohol');

DELETE FROM derived.symptom_facts
WHERE symptom_key NOT IN ('medication_adherence', 'smoking', 'alcohol');

INSERT INTO derived.symptom_facts (patient_device_id, symptom_key, symptom_score, observed_at)
SELECT
    patient_device_id,
    symptom_key,
    (floor(random() * 5) + 1)::int AS symptom_score,
    observed_at
FROM _severity_symptom_backup;

DROP TABLE _severity_symptom_backup;

COMMIT;
