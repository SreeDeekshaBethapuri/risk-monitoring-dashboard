-- Synthetic dev/test data only. Adds Behavioral survey signals for the
-- Patient Detail Signals tab into derived.symptom_facts — same table
-- as symptom signals; nothing in the schema distinguishes "symptom
-- severity" from "behavioral", that's purely a display/grouping label
-- in the Signals tab's metadata, not a schema concept. Idempotent
-- (WHERE NOT EXISTS guard) — safe to re-run. Touches zero existing
-- rows. No new table, no migration.

-- 3 behavioral survey signals, encoded as 0/1 (not a 1-5 severity
-- score) with a plausible-but-synthetic adherence/incidence rate per
-- field. Reuses each patient's existing 'fatigue' timestamps, same as
-- the symptom signal seed, so every signal shares one time axis.
-- These must never be processed by elevated-symptom-period logic —
-- SIGNAL_META's group="Behavioral" (not "Symptoms") is how callers
-- distinguish them; there is no schema-level marker.
WITH fatigue_timestamps AS (
    SELECT patient_device_id, observed_at
    FROM derived.symptom_facts
    WHERE symptom_key = 'fatigue'
),
candidate_behavioral AS (
    SELECT
        t.patient_device_id,
        b.symptom_key,
        t.observed_at,
        CASE b.symptom_key
            WHEN 'medication_adherence' THEN (CASE WHEN random() < 0.85 THEN 1 ELSE 0 END)
            WHEN 'smoking' THEN (CASE WHEN random() < 0.2 THEN 1 ELSE 0 END)
            WHEN 'alcohol' THEN (CASE WHEN random() < 0.25 THEN 1 ELSE 0 END)
        END::numeric AS symptom_score
    FROM fatigue_timestamps t
    CROSS JOIN (VALUES ('medication_adherence'), ('smoking'), ('alcohol')) AS b(symptom_key)
)
INSERT INTO derived.symptom_facts (patient_device_id, symptom_key, symptom_score, observed_at)
SELECT c.patient_device_id, c.symptom_key, c.symptom_score, c.observed_at
FROM candidate_behavioral c
WHERE NOT EXISTS (
    SELECT 1 FROM derived.symptom_facts existing
    WHERE existing.patient_device_id = c.patient_device_id
      AND existing.symptom_key = c.symptom_key
      AND existing.observed_at = c.observed_at
);
