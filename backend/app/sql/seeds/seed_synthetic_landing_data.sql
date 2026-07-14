-- Synthetic dev/test data only. No real patient names, no real
-- patient identifiers, no timestamps taken from real records —
-- everything below is generated relative to now() at seed time.
-- Safe to re-run against an empty dev database; not idempotent
-- against a database that already has these labels (will duplicate).

INSERT INTO app.patient_devices (patient_label, device_external_id, device_type, status, enrolled_at)
VALUES
    ('Synthetic Patient 1', 'SYN-DEV-0001', 'vitalstream+fitbit', 'active', now() - interval '30 days'),
    ('Synthetic Patient 2', 'SYN-DEV-0002', 'vitalstream+fitbit', 'active', now() - interval '28 days'),
    ('Synthetic Patient 3', 'SYN-DEV-0003', 'vitalstream+fitbit', 'active', now() - interval '25 days'),
    ('Synthetic Patient 4', 'SYN-DEV-0004', 'vitalstream+fitbit', 'active', now() - interval '20 days'),
    ('Synthetic Patient 5', 'SYN-DEV-0005', 'vitalstream+fitbit', 'active', now() - interval '15 days');

-- Measurement facts: vitals every 6h and activity metrics every 6h,
-- for the last 14 days, for each synthetic patient.
INSERT INTO derived.measurement_facts (patient_device_id, metric_key, metric_value, observed_at, source)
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
    now() - (hours_ago.h || ' hours')::interval AS observed_at,
    CASE WHEN m.metric_key IN ('steps', 'sleep_hours') THEN 'fitbit' ELSE 'vitalstream' END AS source
FROM app.patient_devices pd
CROSS JOIN (
    VALUES ('hr'), ('sys_bp'), ('dia_bp'), ('map'), ('rr'), ('co'), ('steps'), ('sleep_hours')
) AS m(metric_key)
CROSS JOIN generate_series(0, 336, 6) AS hours_ago(h)
WHERE pd.patient_label LIKE 'Synthetic Patient %';

-- Symptom facts: one synthetic survey response per day per symptom,
-- for the last 14 days. symptom_score is an integer 1-5 severity
-- rating (1=none/minimal ... 5=severe) — see
-- derived.symptom_severity() (080_metric_display_helpers.sql,
-- thresholds updated in 093) for how this scale is classified.
INSERT INTO derived.symptom_facts (patient_device_id, symptom_key, symptom_score, observed_at)
SELECT
    pd.patient_device_id,
    sk.symptom_key,
    (floor(random() * 5) + 1)::int AS symptom_score,
    now() - (days_ago.d || ' days')::interval AS observed_at
FROM app.patient_devices pd
CROSS JOIN (
    VALUES ('fatigue'), ('dyspnea'), ('pain'), ('dizziness')
) AS sk(symptom_key)
CROSS JOIN generate_series(0, 14, 1) AS days_ago(d)
WHERE pd.patient_label LIKE 'Synthetic Patient %';

-- Risk score facts: one synthetic model output every 12h, for the
-- last 14 days.
INSERT INTO derived.risk_score_facts (patient_device_id, risk_score, risk_level, model_name, observed_at)
SELECT
    pd.patient_device_id,
    scored.risk_score,
    CASE
        WHEN scored.risk_score < 0.34 THEN 'low'
        WHEN scored.risk_score < 0.67 THEN 'medium'
        ELSE 'high'
    END AS risk_level,
    'synthetic_seed_model' AS model_name,
    now() - (hours_ago.h || ' hours')::interval AS observed_at
FROM app.patient_devices pd
CROSS JOIN generate_series(0, 336, 12) AS hours_ago(h)
CROSS JOIN LATERAL (SELECT round(random()::numeric, 3) AS risk_score) AS scored
WHERE pd.patient_label LIKE 'Synthetic Patient %';
