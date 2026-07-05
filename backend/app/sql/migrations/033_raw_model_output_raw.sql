-- Raw ingestion landing zone for risk model output. Not read directly
-- by the dashboard.
CREATE TABLE raw.model_output_raw (
    model_output_raw_id BIGSERIAL PRIMARY KEY,
    patient_device_id BIGINT NOT NULL REFERENCES app.patient_devices (patient_device_id),
    model_name TEXT NOT NULL,
    risk_score NUMERIC,
    risk_level TEXT CHECK (risk_level IN ('low', 'medium', 'high')),
    observed_at TIMESTAMPTZ NOT NULL,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    source_payload JSONB
);

CREATE INDEX idx_model_output_raw_patient_device_id ON raw.model_output_raw (patient_device_id);
CREATE INDEX idx_model_output_raw_observed_at ON raw.model_output_raw (observed_at);
CREATE INDEX idx_model_output_raw_risk_level ON raw.model_output_raw (risk_level);
