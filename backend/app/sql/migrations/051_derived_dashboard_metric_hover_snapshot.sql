-- Precomputed per-patient, per-window, per-metric hover detail (min/
-- max/avg/latest + a points array for a sparkline). Read by the hover
-- endpoint. Refreshed by
-- app/sql/refresh/refresh_dashboard_metric_hover_snapshot.sql.
CREATE TABLE derived.dashboard_metric_hover_snapshot (
    dashboard_metric_hover_snapshot_id BIGSERIAL PRIMARY KEY,
    patient_device_id BIGINT NOT NULL REFERENCES app.patient_devices (patient_device_id),
    window_key TEXT NOT NULL,
    metric_key TEXT NOT NULL,
    min_value NUMERIC,
    max_value NUMERIC,
    avg_value NUMERIC,
    latest_value NUMERIC,
    latest_observed_at TIMESTAMPTZ,
    point_count INTEGER NOT NULL DEFAULT 0,
    points JSONB NOT NULL DEFAULT '[]'::jsonb,
    refreshed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (patient_device_id, window_key, metric_key)
);

CREATE INDEX idx_dashboard_metric_hover_snapshot_patient_device_id
    ON derived.dashboard_metric_hover_snapshot (patient_device_id);
CREATE INDEX idx_dashboard_metric_hover_snapshot_window_key
    ON derived.dashboard_metric_hover_snapshot (window_key);
CREATE INDEX idx_dashboard_metric_hover_snapshot_metric_key
    ON derived.dashboard_metric_hover_snapshot (metric_key);
CREATE INDEX idx_dashboard_metric_hover_snapshot_refreshed_at
    ON derived.dashboard_metric_hover_snapshot (refreshed_at);
