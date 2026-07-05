-- Recomputes derived.dashboard_metric_hover_snapshot for every
-- patient, window, and metric from derived.measurement_facts.
-- Idempotent (safe to re-run) via ON CONFLICT upsert.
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
agg AS (
    SELECT
        patient_device_id,
        window_key,
        metric_key,
        min(metric_value) AS min_value,
        max(metric_value) AS max_value,
        avg(metric_value) AS avg_value,
        count(*) AS point_count,
        jsonb_agg(jsonb_build_object('t', observed_at, 'v', metric_value) ORDER BY observed_at) AS points
    FROM scoped_measurements
    GROUP BY patient_device_id, window_key, metric_key
),
latest AS (
    SELECT DISTINCT ON (patient_device_id, window_key, metric_key)
        patient_device_id, window_key, metric_key,
        metric_value AS latest_value,
        observed_at AS latest_observed_at
    FROM scoped_measurements
    ORDER BY patient_device_id, window_key, metric_key, observed_at DESC
)
INSERT INTO derived.dashboard_metric_hover_snapshot (
    patient_device_id, window_key, metric_key, min_value, max_value, avg_value,
    latest_value, latest_observed_at, point_count, points, refreshed_at
)
SELECT
    a.patient_device_id, a.window_key, a.metric_key, a.min_value, a.max_value, a.avg_value,
    l.latest_value, l.latest_observed_at, a.point_count, a.points, now()
FROM agg a
JOIN latest l USING (patient_device_id, window_key, metric_key)
ON CONFLICT (patient_device_id, window_key, metric_key) DO UPDATE SET
    min_value = EXCLUDED.min_value,
    max_value = EXCLUDED.max_value,
    avg_value = EXCLUDED.avg_value,
    latest_value = EXCLUDED.latest_value,
    latest_observed_at = EXCLUDED.latest_observed_at,
    point_count = EXCLUDED.point_count,
    points = EXCLUDED.points,
    refreshed_at = EXCLUDED.refreshed_at;

INSERT INTO ops.job_runs (job_name, status, started_at, finished_at, rows_affected)
SELECT 'refresh_dashboard_metric_hover_snapshot', 'success', now(), now(), count(*)
FROM derived.dashboard_metric_hover_snapshot;

INSERT INTO ops.dashboard_refresh_state (snapshot_name, window_key, last_refreshed_at, last_status, rows_written)
SELECT 'dashboard_metric_hover_snapshot', window_key, now(), 'success', count(*)
FROM derived.dashboard_metric_hover_snapshot
GROUP BY window_key
ON CONFLICT (snapshot_name, window_key) DO UPDATE SET
    last_refreshed_at = EXCLUDED.last_refreshed_at,
    last_status = EXCLUDED.last_status,
    rows_written = EXCLUDED.rows_written;
