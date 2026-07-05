-- Adds the new enrichment columns to the landing read-path view.
-- CREATE OR REPLACE VIEW only allows appending columns at the end of
-- the SELECT list — existing column names/order are unchanged, so
-- this is safe.
CREATE OR REPLACE VIEW derived.v_landing_with_ack AS
SELECT
    s.dashboard_landing_snapshot_id,
    s.patient_device_id,
    pd.patient_label,
    pd.status AS patient_status,
    s.window_key,
    s.metrics,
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
