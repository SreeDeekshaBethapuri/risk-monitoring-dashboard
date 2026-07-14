-- Synthetic dev/test data only. Adds Symptom signals for the Patient
-- Detail Signals tab into derived.symptom_facts. Idempotent (WHERE NOT
-- EXISTS guard) — safe to re-run. Touches zero existing rows. No new
-- table, no migration (symptom_facts.symptom_key has no CHECK
-- constraint, confirmed via schema inspection).

-- 13 new symptom_keys. 'fatigue' already has real synthetic history
-- and is deliberately NOT reseeded here — these new keys reuse each
-- patient's existing 'fatigue' timestamps. symptom_score is an
-- integer 1-5, same scale/generation as the original 4 symptoms
-- (dizziness/dyspnea/fatigue/pain — see seed_synthetic_landing_data.sql),
-- so derived.symptom_severity() classifies them identically with no
-- new logic.
WITH fatigue_timestamps AS (
    SELECT patient_device_id, observed_at
    FROM derived.symptom_facts
    WHERE symptom_key = 'fatigue'
),
candidate_symptoms AS (
    SELECT
        t.patient_device_id,
        s.symptom_key,
        t.observed_at,
        (floor(random() * 5) + 1)::int AS symptom_score
    FROM fatigue_timestamps t
    CROSS JOIN (
        VALUES
            ('abdominal_pain'), ('nausea'), ('diarrhea'), ('constipation'),
            ('headache'), ('fever'), ('tremors'), ('leg_swelling'),
            ('urinary_symptoms'), ('night_time_urination'),
            ('sleep_disturbances'), ('shortness_of_breath'), ('mood_swings')
    ) AS s(symptom_key)
)
INSERT INTO derived.symptom_facts (patient_device_id, symptom_key, symptom_score, observed_at)
SELECT c.patient_device_id, c.symptom_key, c.symptom_score, c.observed_at
FROM candidate_symptoms c
WHERE NOT EXISTS (
    SELECT 1 FROM derived.symptom_facts existing
    WHERE existing.patient_device_id = c.patient_device_id
      AND existing.symptom_key = c.symptom_key
      AND existing.observed_at = c.observed_at
);
