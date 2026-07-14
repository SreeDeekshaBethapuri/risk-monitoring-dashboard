-- Composite index matching the actual query shape used by every
-- symptom-source fetch against derived.symptom_facts (filter on
-- patient_device_id + symptom_key = ANY(...) + observed_at range) —
-- see app/services/signal_data.py and elevated_symptom_period lookups
-- in app/services/symptom_episodes.py. Previously only three separate
-- single-column indexes existed; this is the missing composite.
CREATE INDEX idx_symptom_facts_patient_symptom_observed
    ON derived.symptom_facts (patient_device_id, symptom_key, observed_at);
