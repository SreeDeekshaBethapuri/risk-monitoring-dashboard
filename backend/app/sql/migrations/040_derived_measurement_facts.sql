-- Unified measurement facts (vitalstream + fitbit metrics), normalized
-- for downstream aggregation. metric_key values: hr, sys_bp, dia_bp,
-- map, rr, co, steps, sleep_hours.
CREATE TABLE derived.measurement_facts (
    measurement_fact_id BIGSERIAL PRIMARY KEY,
    patient_device_id BIGINT NOT NULL REFERENCES app.patient_devices (patient_device_id),
    metric_key TEXT NOT NULL,
    metric_value NUMERIC NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL,
    source TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_measurement_facts_patient_device_id ON derived.measurement_facts (patient_device_id);
CREATE INDEX idx_measurement_facts_observed_at ON derived.measurement_facts (observed_at);
CREATE INDEX idx_measurement_facts_metric_key ON derived.measurement_facts (metric_key);
