-- Precomputed per-patient, per-window landing summary. This is the
-- primary table the /api/dashboard/landing endpoint reads from
-- (via derived.v_landing_with_ack). window_key is a patient-relative
-- window (e.g. latest_24h_patient_relative, all_patient_relative),
-- anchored to that patient's own most recent observation, not wall
-- clock now(). Refreshed by
-- app/sql/refresh/refresh_dashboard_landing_snapshot.sql.
CREATE TABLE derived.dashboard_landing_snapshot (
    dashboard_landing_snapshot_id BIGSERIAL PRIMARY KEY,
    patient_device_id BIGINT NOT NULL REFERENCES app.patient_devices (patient_device_id),
    window_key TEXT NOT NULL,
    metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    symptom_score NUMERIC,
    risk_score NUMERIC,
    risk_level TEXT CHECK (risk_level IN ('low', 'medium', 'high')),
    anchor_observed_at TIMESTAMPTZ,
    refreshed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (patient_device_id, window_key)
);

CREATE INDEX idx_dashboard_landing_snapshot_patient_device_id
    ON derived.dashboard_landing_snapshot (patient_device_id);
CREATE INDEX idx_dashboard_landing_snapshot_window_key
    ON derived.dashboard_landing_snapshot (window_key);
CREATE INDEX idx_dashboard_landing_snapshot_risk_level
    ON derived.dashboard_landing_snapshot (risk_level);
CREATE INDEX idx_dashboard_landing_snapshot_refreshed_at
    ON derived.dashboard_landing_snapshot (refreshed_at);
