-- Layered schema: app (identity/operational), raw (ingestion landing zone),
-- derived (facts + dashboard snapshots), ops (job/refresh bookkeeping).
CREATE SCHEMA IF NOT EXISTS app;
CREATE SCHEMA IF NOT EXISTS raw;
CREATE SCHEMA IF NOT EXISTS derived;
CREATE SCHEMA IF NOT EXISTS ops;
