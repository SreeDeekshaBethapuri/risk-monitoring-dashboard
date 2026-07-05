-- Recomputes derived.dashboard_landing_snapshot for every patient and
-- every supported patient-relative window, from the derived fact
-- tables. Idempotent (safe to re-run) via ON CONFLICT upsert.
--
-- metrics is a JSON object keyed by metric_key, each value carrying
-- everything the landing table needs to render a cell without a live
-- hover fetch: {value, unit, severity, trend, observed_at,
-- percent_of_reference}. severity/trend come from the shared
-- derived.metric_severity()/derived.metric_trend() helpers (see
-- 080_metric_display_helpers.sql) so they match the hover endpoint.
WITH windows(window_key, window_interval) AS (
    VALUES
        ('latest_6h_patient_relative', interval '6 hours'),
        ('latest_12h_patient_relative', interval '12 hours'),
        ('latest_24h_patient_relative', interval '24 hours'),
        ('latest_72h_patient_relative', interval '72 hours'),
        ('latest_7d_patient_relative', interval '7 days'),
        ('latest_14d_patient_relative', interval '14 days'),
        ('all_patient_relative', NULL)
),
patient_windows AS (
    SELECT
        a.patient_device_id,
        a.anchor_observed_at,
        w.window_key,
        CASE WHEN w.window_interval IS NULL THEN NULL ELSE a.anchor_observed_at - w.window_interval END AS window_start
    FROM derived.v_patient_anchor_times a
    CROSS JOIN windows w
),
scoped_measurements AS (
    SELECT
        pw.patient_device_id,
        pw.window_key,
        mf.metric_key,
        mf.metric_value,
        mf.observed_at
    FROM patient_windows pw
    JOIN derived.measurement_facts mf
        ON mf.patient_device_id = pw.patient_device_id
       AND mf.observed_at <= pw.anchor_observed_at
       AND (pw.window_start IS NULL OR mf.observed_at >= pw.window_start)
),
metric_latest AS (
    SELECT DISTINCT ON (patient_device_id, window_key, metric_key)
        patient_device_id, window_key, metric_key,
        metric_value AS latest_value, observed_at AS latest_observed_at
    FROM scoped_measurements
    ORDER BY patient_device_id, window_key, metric_key, observed_at DESC
),
metric_first AS (
    SELECT DISTINCT ON (patient_device_id, window_key, metric_key)
        patient_device_id, window_key, metric_key, metric_value AS first_value
    FROM scoped_measurements
    ORDER BY patient_device_id, window_key, metric_key, observed_at ASC
),
metric_enriched AS (
    SELECT
        l.patient_device_id,
        l.window_key,
        l.metric_key,
        l.latest_value,
        l.latest_observed_at,
        derived.metric_severity(l.metric_key, l.latest_value) AS severity,
        derived.metric_trend(f.first_value, l.latest_value) AS trend,
        CASE
            WHEN l.metric_key IN ('steps', 'sleep_hours')
                 AND f.first_value IS NOT NULL AND f.first_value <> 0
                THEN ROUND((l.latest_value / f.first_value) * 100)
            ELSE NULL
        END AS percent_of_reference,
        CASE l.metric_key
            WHEN 'hr' THEN 'bpm'
            WHEN 'sys_bp' THEN 'mmHg'
            WHEN 'dia_bp' THEN 'mmHg'
            WHEN 'co' THEN 'L/min'
            WHEN 'map' THEN 'mmHg'
            WHEN 'rr' THEN 'br/min'
            WHEN 'steps' THEN 'steps'
            WHEN 'sleep_hours' THEN 'h'
        END AS unit
    FROM metric_latest l
    LEFT JOIN metric_first f USING (patient_device_id, window_key, metric_key)
),
metric_agg AS (
    SELECT
        patient_device_id,
        window_key,
        jsonb_object_agg(
            metric_key,
            jsonb_build_object(
                'value', latest_value,
                'unit', unit,
                'severity', severity,
                'trend', trend,
                'observed_at', latest_observed_at,
                'percent_of_reference', percent_of_reference
            )
        ) AS metrics
    FROM metric_enriched
    GROUP BY patient_device_id, window_key
),
symptom_readings AS (
    SELECT
        pw.patient_device_id,
        pw.window_key,
        latest.symptom_key,
        latest.symptom_score,
        latest.observed_at
    FROM patient_windows pw
    JOIN LATERAL (
        SELECT DISTINCT ON (sf.symptom_key) sf.symptom_key, sf.symptom_score, sf.observed_at
        FROM derived.symptom_facts sf
        WHERE sf.patient_device_id = pw.patient_device_id
          AND sf.observed_at <= pw.anchor_observed_at
          AND (pw.window_start IS NULL OR sf.observed_at >= pw.window_start)
        ORDER BY sf.symptom_key, sf.observed_at DESC
    ) latest ON true
),
symptom_bucketed AS (
    SELECT *, derived.symptom_severity(symptom_score) AS severity
    FROM symptom_readings
),
symptom_agg AS (
    SELECT
        patient_device_id,
        window_key,
        COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'symptom_key', symptom_key,
                    'score', symptom_score,
                    'severity', severity,
                    'observed_at', observed_at
                ) ORDER BY symptom_score DESC
            ) FILTER (WHERE severity <> 'none'),
            '[]'::jsonb
        ) AS items,
        jsonb_build_object(
            'severe', count(*) FILTER (WHERE severity = 'severe'),
            'moderate', count(*) FILTER (WHERE severity = 'moderate'),
            'mild', count(*) FILTER (WHERE severity = 'mild')
        ) AS summary,
        max(symptom_score) FILTER (WHERE severity <> 'none') AS top_score
    FROM symptom_bucketed
    GROUP BY patient_device_id, window_key
),
risk_readings AS (
    SELECT pw.patient_device_id, pw.window_key, rf.risk_score, rf.risk_level, rf.observed_at
    FROM patient_windows pw
    JOIN derived.risk_score_facts rf
        ON rf.patient_device_id = pw.patient_device_id
       AND rf.observed_at <= pw.anchor_observed_at
       AND (pw.window_start IS NULL OR rf.observed_at >= pw.window_start)
),
risk_latest AS (
    SELECT DISTINCT ON (patient_device_id, window_key)
        patient_device_id, window_key, risk_score, risk_level
    FROM risk_readings
    ORDER BY patient_device_id, window_key, observed_at DESC
),
risk_first AS (
    SELECT DISTINCT ON (patient_device_id, window_key)
        patient_device_id, window_key, risk_score AS first_risk_score
    FROM risk_readings
    ORDER BY patient_device_id, window_key, observed_at ASC
),
risk_agg AS (
    SELECT
        l.patient_device_id,
        l.window_key,
        l.risk_score,
        l.risk_level,
        derived.metric_trend(f.first_risk_score, l.risk_score) AS risk_trend
    FROM risk_latest l
    LEFT JOIN risk_first f USING (patient_device_id, window_key)
)
INSERT INTO derived.dashboard_landing_snapshot (
    patient_device_id, window_key, metrics, symptom_score, symptom_summary, symptom_items,
    risk_score, risk_level, risk_trend, anchor_observed_at, refreshed_at
)
SELECT
    pw.patient_device_id,
    pw.window_key,
    COALESCE(ma.metrics, '{}'::jsonb),
    sa.top_score,
    COALESCE(sa.summary, jsonb_build_object('severe', 0, 'moderate', 0, 'mild', 0)),
    COALESCE(sa.items, '[]'::jsonb),
    ra.risk_score,
    ra.risk_level,
    ra.risk_trend,
    pw.anchor_observed_at,
    now()
FROM patient_windows pw
LEFT JOIN metric_agg ma USING (patient_device_id, window_key)
LEFT JOIN symptom_agg sa USING (patient_device_id, window_key)
LEFT JOIN risk_agg ra USING (patient_device_id, window_key)
ON CONFLICT (patient_device_id, window_key) DO UPDATE SET
    metrics = EXCLUDED.metrics,
    symptom_score = EXCLUDED.symptom_score,
    symptom_summary = EXCLUDED.symptom_summary,
    symptom_items = EXCLUDED.symptom_items,
    risk_score = EXCLUDED.risk_score,
    risk_level = EXCLUDED.risk_level,
    risk_trend = EXCLUDED.risk_trend,
    anchor_observed_at = EXCLUDED.anchor_observed_at,
    refreshed_at = EXCLUDED.refreshed_at;

INSERT INTO ops.job_runs (job_name, status, started_at, finished_at, rows_affected)
SELECT 'refresh_dashboard_landing_snapshot', 'success', now(), now(), count(*)
FROM derived.dashboard_landing_snapshot;

INSERT INTO ops.dashboard_refresh_state (snapshot_name, window_key, last_refreshed_at, last_status, rows_written)
SELECT 'dashboard_landing_snapshot', window_key, now(), 'success', count(*)
FROM derived.dashboard_landing_snapshot
GROUP BY window_key
ON CONFLICT (snapshot_name, window_key) DO UPDATE SET
    last_refreshed_at = EXCLUDED.last_refreshed_at,
    last_status = EXCLUDED.last_status,
    rows_written = EXCLUDED.rows_written;
