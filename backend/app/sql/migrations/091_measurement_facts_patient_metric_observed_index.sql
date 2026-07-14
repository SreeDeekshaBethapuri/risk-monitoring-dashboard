-- Composite index matching the actual query shape used by every
-- Fitbit-source fetch against derived.measurement_facts (filter on
-- patient_device_id + metric_key = ANY(...) + observed_at range) —
-- see app/services/signal_data.py. Previously only three separate
-- single-column indexes existed (patient_device_id, metric_key,
-- observed_at individually); this is the missing composite. Mirrors
-- the composite index derived.vitalstream_signal_facts already has
-- (090_derived_vitalstream_signal_facts.sql) — that table does not
-- need a second index, only this one and symptom_facts (092) were
-- missing it.
CREATE INDEX idx_measurement_facts_patient_metric_observed
    ON derived.measurement_facts (patient_device_id, metric_key, observed_at);
