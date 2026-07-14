-- Synthetic dev/test data only. Populates derived.vitalstream_signal_facts
-- for the Patient Detail Signals tab. Idempotent (WHERE NOT EXISTS
-- guards, backstopped by the table's unique index on
-- patient_device_id + raw_metric_key + observed_at) — safe to re-run.
-- Touches zero existing rows in any other table.

-- Part A: the 6 "core vitals" already have real synthetic history in
-- derived.measurement_facts — copy them rather than regenerating,
-- translating metric_key to the short raw_metric_key this feature
-- uses (sys_bp->sys, dia_bp->dia, rr->resp; hr/map/co unchanged).
-- source_table records the true provenance (this is a copy, not a raw
-- ingestion read — raw.vitalstream_raw has never been populated).
WITH core_vitals AS (
    SELECT
        mf.patient_device_id,
        CASE mf.metric_key
            WHEN 'sys_bp' THEN 'sys'
            WHEN 'dia_bp' THEN 'dia'
            WHEN 'rr' THEN 'resp'
            ELSE mf.metric_key
        END AS raw_metric_key,
        mf.observed_at,
        mf.metric_value::double precision AS value
    FROM derived.measurement_facts mf
    WHERE mf.source = 'vitalstream'
      AND mf.metric_key IN ('hr', 'sys_bp', 'dia_bp', 'map', 'rr', 'co')
)
INSERT INTO derived.vitalstream_signal_facts
    (patient_device_id, source, source_table, raw_metric_key, display_metric_key, observed_at, value, raw_payload)
SELECT
    c.patient_device_id, 'vitalstream', 'derived.measurement_facts',
    c.raw_metric_key, c.raw_metric_key, c.observed_at, c.value, NULL
FROM core_vitals c
WHERE NOT EXISTS (
    SELECT 1 FROM derived.vitalstream_signal_facts existing
    WHERE existing.patient_device_id = c.patient_device_id
      AND existing.raw_metric_key = c.raw_metric_key
      AND existing.observed_at = c.observed_at
);

-- Part B: the 7 "advanced hemodynamics" fields (bv, ibi, lvet, sv, ci,
-- svi, as) don't exist in any raw or derived table today — generate
-- fresh synthetic values, reusing the same observed_at timestamps
-- already used for 'hr' per patient (so every signal lines up on the
-- same time axis with no gaps to reconcile in the chart). Ranges are
-- clearly-synthetic placeholders, not clinically validated — real
-- unit/range metadata is TBD per product decision (see plan), to be
-- revisited in the full metric-metadata pass. source_table is
-- 'synthetic_seed', never implying a hardware/raw-ingestion origin.
WITH hr_timestamps AS (
    SELECT patient_device_id, observed_at
    FROM derived.measurement_facts
    WHERE metric_key = 'hr' AND source = 'vitalstream'
),
candidate_advanced AS (
    SELECT
        t.patient_device_id,
        m.raw_metric_key,
        t.observed_at,
        CASE m.raw_metric_key
            WHEN 'bv' THEN round((random() * 3)::numeric, 2)
            WHEN 'ibi' THEN round((700 + random() * 400)::numeric, 1)
            WHEN 'lvet' THEN round((280 + random() * 80)::numeric, 1)
            WHEN 'sv' THEN round((60 + random() * 40)::numeric, 1)
            WHEN 'ci' THEN round((2.5 + random() * 1.7)::numeric, 2)
            WHEN 'svi' THEN round((30 + random() * 15)::numeric, 1)
            WHEN 'as' THEN round((random() * 3)::numeric, 2)
        END::double precision AS value
    FROM hr_timestamps t
    CROSS JOIN (VALUES ('bv'), ('ibi'), ('lvet'), ('sv'), ('ci'), ('svi'), ('as')) AS m(raw_metric_key)
)
INSERT INTO derived.vitalstream_signal_facts
    (patient_device_id, source, source_table, raw_metric_key, display_metric_key, observed_at, value, raw_payload)
SELECT
    c.patient_device_id, 'vitalstream', 'synthetic_seed',
    c.raw_metric_key, c.raw_metric_key, c.observed_at, c.value, NULL
FROM candidate_advanced c
WHERE NOT EXISTS (
    SELECT 1 FROM derived.vitalstream_signal_facts existing
    WHERE existing.patient_device_id = c.patient_device_id
      AND existing.raw_metric_key = c.raw_metric_key
      AND existing.observed_at = c.observed_at
);
