-- Additive only: same table, same primary key. Adds columns so the
-- landing snapshot can carry itemized symptom buckets and a risk
-- trend, instead of just the single aggregate symptom_score it had.
ALTER TABLE derived.dashboard_landing_snapshot
    ADD COLUMN symptom_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN symptom_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN risk_trend TEXT;
