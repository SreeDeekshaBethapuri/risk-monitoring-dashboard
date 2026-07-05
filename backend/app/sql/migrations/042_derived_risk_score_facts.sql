CREATE TABLE derived.risk_score_facts (
    risk_score_fact_id BIGSERIAL PRIMARY KEY,
    patient_device_id BIGINT NOT NULL REFERENCES app.patient_devices (patient_device_id),
    risk_score NUMERIC NOT NULL,
    risk_level TEXT NOT NULL CHECK (risk_level IN ('low', 'medium', 'high')),
    model_name TEXT NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_risk_score_facts_patient_device_id ON derived.risk_score_facts (patient_device_id);
CREATE INDEX idx_risk_score_facts_observed_at ON derived.risk_score_facts (observed_at);
CREATE INDEX idx_risk_score_facts_risk_level ON derived.risk_score_facts (risk_level);
