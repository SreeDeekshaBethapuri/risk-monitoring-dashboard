-- Synthetic dev/test data only. Adds Fitbit signals for the Patient
-- Detail Signals tab into derived.measurement_facts (source='fitbit').
-- Idempotent (WHERE NOT EXISTS guard) — safe to re-run. Touches zero
-- existing rows. No new table, no migration (measurement_facts.metric_key
-- has no CHECK constraint, confirmed via schema inspection).

-- 12 new Fitbit metric_keys. 'steps' already has real synthetic
-- history and is deliberately NOT reseeded here — these new keys reuse
-- each patient's existing 'steps' timestamps so every Fitbit signal
-- shares one consistent time axis. Ranges are clearly-synthetic
-- placeholders (no real Fitbit unit/range spec given), same
-- documented-placeholder approach as the VitalStream advanced-field seed.
WITH steps_timestamps AS (
    SELECT patient_device_id, observed_at
    FROM derived.measurement_facts
    WHERE metric_key = 'steps' AND source = 'fitbit'
),
candidate_fitbit AS (
    SELECT
        t.patient_device_id,
        m.metric_key,
        t.observed_at,
        CASE m.metric_key
            WHEN 'calories' THEN round((1400 + random() * 1800)::numeric, 0)
            WHEN 'distance' THEN round((0.5 + random() * 7.5)::numeric, 2)
            WHEN 'elevation' THEN round((random() * 60)::numeric, 0)
            WHEN 'floors' THEN round((random() * 20)::numeric, 0)
            WHEN 'heart_rate' THEN round((55 + random() * 55)::numeric, 0)
            WHEN 'heart_rate_summary' THEN round((55 + random() * 35)::numeric, 0)
            WHEN 'minutesFairlyActive' THEN round((random() * 60)::numeric, 0)
            WHEN 'minutesLightlyActive' THEN round((60 + random() * 180)::numeric, 0)
            WHEN 'minutesSedentary' THEN round((500 + random() * 400)::numeric, 0)
            WHEN 'minutesVeryActive' THEN round((random() * 90)::numeric, 0)
            WHEN 'sleep' THEN round((4 + random() * 5.5)::numeric, 1)
            WHEN 'sleep_summary' THEN round((40 + random() * 55)::numeric, 0)
        END::numeric AS metric_value
    FROM steps_timestamps t
    CROSS JOIN (
        VALUES
            ('calories'), ('distance'), ('elevation'), ('floors'),
            ('heart_rate'), ('heart_rate_summary'), ('minutesFairlyActive'),
            ('minutesLightlyActive'), ('minutesSedentary'), ('minutesVeryActive'),
            ('sleep'), ('sleep_summary')
    ) AS m(metric_key)
)
INSERT INTO derived.measurement_facts (patient_device_id, metric_key, metric_value, observed_at, source)
SELECT c.patient_device_id, c.metric_key, c.metric_value, c.observed_at, 'fitbit'
FROM candidate_fitbit c
WHERE NOT EXISTS (
    SELECT 1 FROM derived.measurement_facts existing
    WHERE existing.patient_device_id = c.patient_device_id
      AND existing.metric_key = c.metric_key
      AND existing.source = 'fitbit'
      AND existing.observed_at = c.observed_at
);
