-- The physical column on derived.dashboard_landing_snapshot stays
-- "metrics" (not renamed — refresh_dashboard_landing_snapshot.sql keeps
-- writing to that column name). This migration only changes what the
-- read-path view calls it, so the API's metric_latest field maps
-- directly to a same-named SQL column instead of relying on a Python
-- kwarg rename.
--
-- CREATE OR REPLACE VIEW cannot rename an existing output column
-- (Postgres requires the same column names/order as before, only
-- allowing new columns appended at the end), so this drops and
-- recreates the view instead. Views hold no data, so nothing is lost —
-- no table is touched, no rows are dropped.
DROP VIEW derived.v_landing_with_ack;

CREATE VIEW derived.v_landing_with_ack AS
SELECT
    s.dashboard_landing_snapshot_id,
    s.patient_device_id,
    pd.patient_label,
    pd.status AS patient_status,
    s.window_key,
    s.metrics AS metric_latest,
    s.symptom_score,
    s.risk_score,
    s.risk_level,
    s.anchor_observed_at,
    s.refreshed_at,
    ack.ack_status,
    ack.acknowledged_by,
    ack.acknowledged_at,
    ack.comment AS ack_comment,
    s.symptom_summary,
    s.symptom_items,
    s.risk_trend
FROM derived.dashboard_landing_snapshot s
JOIN app.patient_devices pd ON pd.patient_device_id = s.patient_device_id
LEFT JOIN app.v_current_acknowledgments ack ON ack.patient_device_id = s.patient_device_id;
