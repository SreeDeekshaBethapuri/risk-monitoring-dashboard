CREATE TABLE derived.symptom_facts (
    symptom_fact_id BIGSERIAL PRIMARY KEY,
    patient_device_id BIGINT NOT NULL REFERENCES app.patient_devices (patient_device_id),
    symptom_key TEXT NOT NULL,
    symptom_score NUMERIC NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_symptom_facts_patient_device_id ON derived.symptom_facts (patient_device_id);
CREATE INDEX idx_symptom_facts_observed_at ON derived.symptom_facts (observed_at);
CREATE INDEX idx_symptom_facts_symptom_key ON derived.symptom_facts (symptom_key);
