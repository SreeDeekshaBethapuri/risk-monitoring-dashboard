-- Last-refresh bookkeeping per snapshot table, per window. Written by
-- the refresh scripts under app/sql/refresh/.
CREATE TABLE ops.dashboard_refresh_state (
    snapshot_name TEXT NOT NULL,
    window_key TEXT NOT NULL,
    last_refreshed_at TIMESTAMPTZ,
    last_status TEXT CHECK (last_status IN ('success', 'failed')),
    rows_written INTEGER,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (snapshot_name, window_key)
);

CREATE INDEX idx_dashboard_refresh_state_last_refreshed_at
    ON ops.dashboard_refresh_state (last_refreshed_at);
