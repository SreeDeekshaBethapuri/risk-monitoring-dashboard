-- Raw ingestion landing zone for symptom survey responses. Not read
-- directly by the dashboard.
CREATE TABLE raw.survey_raw (
    survey_raw_id BIGSERIAL PRIMARY KEY,
    patient_device_id BIGINT NOT NULL REFERENCES app.patient_devices (patient_device_id),
    symptom_key TEXT NOT NULL,
    symptom_value NUMERIC,
    observed_at TIMESTAMPTZ NOT NULL,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    source_payload JSONB
);

CREATE INDEX idx_survey_raw_patient_device_id ON raw.survey_raw (patient_device_id);
CREATE INDEX idx_survey_raw_observed_at ON raw.survey_raw (observed_at);
