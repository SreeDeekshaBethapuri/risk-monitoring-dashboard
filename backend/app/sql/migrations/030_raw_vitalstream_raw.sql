-- Raw ingestion landing zone for the vitalstream source (hr, sys_bp,
-- dia_bp, map, rr, co). Not read directly by the dashboard.
CREATE TABLE raw.vitalstream_raw (
    vitalstream_raw_id BIGSERIAL PRIMARY KEY,
    patient_device_id BIGINT NOT NULL REFERENCES app.patient_devices (patient_device_id),
    metric_key TEXT NOT NULL,
    metric_value NUMERIC,
    observed_at TIMESTAMPTZ NOT NULL,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    source_payload JSONB
);

CREATE INDEX idx_vitalstream_raw_patient_device_id ON raw.vitalstream_raw (patient_device_id);
CREATE INDEX idx_vitalstream_raw_observed_at ON raw.vitalstream_raw (observed_at);
CREATE INDEX idx_vitalstream_raw_metric_key ON raw.vitalstream_raw (metric_key);
