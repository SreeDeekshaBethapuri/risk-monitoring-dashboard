-- Shared per-metric display helpers, used both when refreshing
-- derived.dashboard_landing_snapshot (app/sql/refresh/refresh_dashboard_landing_snapshot.sql)
-- and when reading derived.dashboard_metric_hover_snapshot
-- (backend/app/services/hover_service.py), so severity thresholds live
-- in exactly one place instead of drifting between SQL and Python.
-- Thresholds are lifted directly from the prototype's getStatus() /
-- trendDirection() / getSeverity() functions.

CREATE OR REPLACE FUNCTION derived.metric_severity(p_metric_key TEXT, p_value NUMERIC)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
SELECT CASE
    WHEN p_value IS NULL THEN NULL
    WHEN p_metric_key = 'hr' THEN
        CASE WHEN p_value >= 130 OR p_value <= 45 THEN 'critical'
             WHEN p_value >= 110 OR p_value <= 55 THEN 'high'
             WHEN p_value >= 95 OR p_value <= 60 THEN 'mild'
             ELSE 'stable' END
    WHEN p_metric_key = 'sys_bp' THEN
        CASE WHEN p_value >= 160 OR p_value <= 80 THEN 'critical'
             WHEN p_value >= 140 OR p_value <= 90 THEN 'high'
             WHEN p_value >= 130 THEN 'mild'
             ELSE 'stable' END
    WHEN p_metric_key = 'dia_bp' THEN
        CASE WHEN p_value >= 110 OR p_value <= 50 THEN 'critical'
             WHEN p_value >= 90 OR p_value <= 55 THEN 'high'
             WHEN p_value >= 80 THEN 'mild'
             ELSE 'stable' END
    WHEN p_metric_key = 'co' THEN
        CASE WHEN p_value < 2.5 OR p_value > 10 THEN 'critical'
             WHEN p_value < 3.5 OR p_value > 9 THEN 'high'
             WHEN p_value < 4.0 OR p_value > 8.5 THEN 'mild'
             ELSE 'stable' END
    WHEN p_metric_key = 'map' THEN
        CASE WHEN p_value < 60 OR p_value > 110 THEN 'critical'
             WHEN p_value < 65 OR p_value > 100 THEN 'high'
             WHEN p_value < 70 OR p_value > 95 THEN 'mild'
             ELSE 'stable' END
    WHEN p_metric_key = 'rr' THEN
        CASE WHEN p_value >= 28 OR p_value <= 8 THEN 'critical'
             WHEN p_value >= 22 OR p_value <= 10 THEN 'high'
             WHEN p_value >= 18 OR p_value <= 12 THEN 'mild'
             ELSE 'stable' END
    WHEN p_metric_key = 'steps' THEN
        CASE WHEN p_value < 1200 THEN 'high'
             WHEN p_value < 3500 THEN 'mild'
             ELSE 'stable' END
    WHEN p_metric_key = 'sleep_hours' THEN
        CASE WHEN p_value < 4.5 THEN 'critical'
             WHEN p_value < 5.5 THEN 'high'
             WHEN p_value < 6.5 THEN 'mild'
             ELSE 'stable' END
    ELSE NULL
END;
$$;

-- Two-point trend: compares the first and last value seen in a window.
-- Reused for both per-metric trend and risk_trend (matches the
-- prototype's trendDirection(), which only looks at slice[0] and
-- slice[last] regardless of how many points are in between).
CREATE OR REPLACE FUNCTION derived.metric_trend(p_first_value NUMERIC, p_last_value NUMERIC)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
SELECT CASE
    WHEN p_first_value IS NULL OR p_last_value IS NULL THEN NULL
    WHEN (p_last_value - p_first_value) > GREATEST(ABS(p_first_value) * 0.03, 0.5) THEN 'up'
    WHEN (p_last_value - p_first_value) < -GREATEST(ABS(p_first_value) * 0.03, 0.5) THEN 'down'
    ELSE 'stable'
END;
$$;

-- Per-symptom severity bucket (matches the prototype's getSeverity()).
-- 'none' means below the mild threshold — callers exclude 'none' items
-- from bucket counts/lists, same as the prototype.
CREATE OR REPLACE FUNCTION derived.symptom_severity(p_score NUMERIC)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
SELECT CASE
    WHEN p_score IS NULL THEN NULL
    WHEN p_score >= 4 THEN 'severe'
    WHEN p_score >= 2 THEN 'moderate'
    WHEN p_score >= 1 THEN 'mild'
    ELSE 'none'
END;
$$;
