-- Current (latest) acknowledgment/comment state per patient device,
-- derived from the append-only ack event log.
CREATE VIEW app.v_current_acknowledgments AS
SELECT DISTINCT ON (patient_device_id)
    patient_device_id,
    ack_status,
    acknowledged_by,
    acknowledged_at,
    comment,
    created_at
FROM app.patient_device_acknowledgments
ORDER BY patient_device_id, created_at DESC;

-- Per-patient anchor time: the most recent observation across all
-- fact tables. Patient-relative windows (e.g. latest_24h_patient_relative)
-- are computed relative to this, not to wall-clock now().
CREATE VIEW derived.v_patient_anchor_times AS
SELECT patient_device_id, MAX(observed_at) AS anchor_observed_at
FROM (
    SELECT patient_device_id, observed_at FROM derived.measurement_facts
    UNION ALL
    SELECT patient_device_id, observed_at FROM derived.symptom_facts
    UNION ALL
    SELECT patient_device_id, observed_at FROM derived.risk_score_facts
) all_observations
GROUP BY patient_device_id;

-- Runtime read path for the landing page: precomputed snapshot joined
-- live with patient identity and current ack/comment state.
CREATE VIEW derived.v_landing_with_ack AS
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
    ack.comment AS ack_comment
FROM derived.dashboard_landing_snapshot s
JOIN app.patient_devices pd ON pd.patient_device_id = s.patient_device_id
LEFT JOIN app.v_current_acknowledgments ack ON ack.patient_device_id = s.patient_device_id;
