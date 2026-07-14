-- Synthetic dev/test data only (same patients as
-- seed_synthetic_landing_data.sql, matched by label). Additive density
-- top-up for the patient detail page's 24h/48h/72h graphs, which need
-- denser data than the original seed's 6h/12h cadence provides.
--
-- Idempotent: observed_at is anchored to date_trunc('hour', now()),
-- not raw now(), so re-running within the same clock hour recomputes
-- the exact same timestamps and the NOT EXISTS guards below skip them.
-- Keyed on patient_device_id + metric_key + source + observed_at for
-- measurement_facts, and patient_device_id + model_name + observed_at
-- for risk_score_facts. Never touches app.patient_devices or existing
-- rows from the original seed.

-- Measurement facts: vitals + activity metrics every hour, for the
-- most recent 72 hours, for each synthetic patient.
WITH candidate_measurements AS (
    SELECT
        pd.patient_device_id,
        m.metric_key,
        CASE m.metric_key
            WHEN 'hr' THEN round((60 + random() * 40)::numeric, 1)
            WHEN 'sys_bp' THEN round((105 + random() * 35)::numeric, 1)
            WHEN 'dia_bp' THEN round((65 + random() * 25)::numeric, 1)
            WHEN 'map' THEN round((75 + random() * 20)::numeric, 1)
            WHEN 'rr' THEN round((12 + random() * 10)::numeric, 1)
            WHEN 'co' THEN round((4 + random() * 3)::numeric, 2)
            WHEN 'steps' THEN round((random() * 9000)::numeric, 0)
            WHEN 'sleep_hours' THEN round((3 + random() * 6)::numeric, 1)
        END AS metric_value,
        date_trunc('hour', now()) - (hours_ago.h || ' hours')::interval AS observed_at,
        CASE WHEN m.metric_key IN ('steps', 'sleep_hours') THEN 'fitbit' ELSE 'vitalstream' END AS source
    FROM app.patient_devices pd
    CROSS JOIN (
        VALUES ('hr'), ('sys_bp'), ('dia_bp'), ('map'), ('rr'), ('co'), ('steps'), ('sleep_hours')
    ) AS m(metric_key)
    CROSS JOIN generate_series(0, 71) AS hours_ago(h)
    WHERE pd.patient_label LIKE 'Synthetic Patient %'
)
INSERT INTO derived.measurement_facts (patient_device_id, metric_key, metric_value, observed_at, source)
SELECT c.patient_device_id, c.metric_key, c.metric_value, c.observed_at, c.source
FROM candidate_measurements c
WHERE NOT EXISTS (
    SELECT 1 FROM derived.measurement_facts existing
    WHERE existing.patient_device_id = c.patient_device_id
      AND existing.metric_key = c.metric_key
      AND existing.source = c.source
      AND existing.observed_at = c.observed_at
);

-- Risk score facts: one synthetic model output every hour, for the
-- most recent 72 hours. Distinct model_name from the original seed's
-- 'synthetic_seed_model' so this top-up's rows are unambiguous.
WITH candidate_risk_scores AS (
    SELECT
        pd.patient_device_id,
        scored.risk_score,
        CASE
            WHEN scored.risk_score < 0.34 THEN 'low'
            WHEN scored.risk_score < 0.67 THEN 'medium'
            ELSE 'high'
        END AS risk_level,
        'synthetic_seed_model_density' AS model_name,
        date_trunc('hour', now()) - (hours_ago.h || ' hours')::interval AS observed_at
    FROM app.patient_devices pd
    CROSS JOIN generate_series(0, 71) AS hours_ago(h)
    CROSS JOIN LATERAL (SELECT round(random()::numeric, 3) AS risk_score) AS scored
    WHERE pd.patient_label LIKE 'Synthetic Patient %'
)
INSERT INTO derived.risk_score_facts (patient_device_id, risk_score, risk_level, model_name, observed_at)
SELECT c.patient_device_id, c.risk_score, c.risk_level, c.model_name, c.observed_at
FROM candidate_risk_scores c
WHERE NOT EXISTS (
    SELECT 1 FROM derived.risk_score_facts existing
    WHERE existing.patient_device_id = c.patient_device_id
      AND existing.model_name = c.model_name
      AND existing.observed_at = c.observed_at
);
