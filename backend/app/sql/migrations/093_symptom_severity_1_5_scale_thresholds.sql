-- Rethresholds derived.symptom_severity() for the corrected 1-5
-- integer severity scale (see seed_synthetic_landing_data.sql,
-- seed_synthetic_symptom_signals.sql, and
-- seeds/fix_synthetic_severity_symptom_scale.sql — symptom_score was
-- previously a 0-10 continuous value; 080_metric_display_helpers.sql's
-- original thresholds were built for that scale). Return vocabulary
-- is unchanged (severe/moderate/mild/none) — only the cut points move,
-- so every caller (refresh_dashboard_landing_snapshot.sql,
-- patient_detail_service.py) keeps working without any Python changes.
--
-- Conservative mapping: 1 -> none/minimal, 2 -> mild, 3 -> moderate,
-- 4 or 5 -> severe.
CREATE OR REPLACE FUNCTION derived.symptom_severity(p_score NUMERIC)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
SELECT CASE
    WHEN p_score IS NULL THEN NULL
    WHEN p_score >= 4 THEN 'severe'
    WHEN p_score >= 3 THEN 'moderate'
    WHEN p_score >= 2 THEN 'mild'
    ELSE 'none'
END;
$$;
