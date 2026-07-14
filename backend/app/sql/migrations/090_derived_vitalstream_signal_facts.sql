-- Isolated table for the Patient Detail Signals tab (VitalStream raw
-- telemetry exploration). Deliberately NOT added to
-- derived.measurement_facts: that table's metric_key set is hardcoded
-- across the landing snapshot refresh, the hover snapshot refresh, and
-- METRIC_META/ALL_METRIC_KEYS — adding new keys there risks those
-- pipelines mishandling unknown keys. Signals reads only from here.
CREATE TABLE derived.vitalstream_signal_facts (
    vitalstream_signal_fact_id BIGSERIAL PRIMARY KEY,
    patient_device_id BIGINT NOT NULL REFERENCES app.patient_devices (patient_device_id),
    source TEXT NOT NULL DEFAULT 'vitalstream',
    -- Provenance: 'derived.measurement_facts' for the 6 core vitals
    -- copied from existing synthetic history, 'synthetic_seed' for the
    -- 7 advanced hemodynamics fields generated fresh (no raw/derived
    -- source exists for those yet). Never a raw ingestion table name —
    -- none has ever been populated for VitalStream in this database.
    source_table TEXT NOT NULL,
    raw_metric_key TEXT NOT NULL,
    display_metric_key TEXT NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL,
    value DOUBLE PRECISION NOT NULL,
    raw_payload JSONB,
    refreshed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_vitalstream_signal_facts_patient_observed
    ON derived.vitalstream_signal_facts (patient_device_id, observed_at);
CREATE INDEX idx_vitalstream_signal_facts_patient_metric_observed
    ON derived.vitalstream_signal_facts (patient_device_id, raw_metric_key, observed_at);
CREATE INDEX idx_vitalstream_signal_facts_source_metric
    ON derived.vitalstream_signal_facts (source, raw_metric_key);

-- DB-level uniqueness guarantee (not just the seed's app-level
-- WHERE NOT EXISTS guard) — a duplicate insert fails loudly instead of
-- silently double-counting a point.
CREATE UNIQUE INDEX ux_vitalstream_signal_fact_unique_point
    ON derived.vitalstream_signal_facts (patient_device_id, raw_metric_key, observed_at);
