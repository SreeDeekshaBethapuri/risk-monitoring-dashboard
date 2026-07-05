-- Append-only ack/comment event log. "Current" state is derived via
-- app.v_current_acknowledgments (see 070_views_for_landing.sql) and
-- live-joined into the landing read path — never precomputed into a
-- snapshot, so ack/comment changes show up immediately.
CREATE TABLE app.patient_device_acknowledgments (
    ack_id BIGSERIAL PRIMARY KEY,
    patient_device_id BIGINT NOT NULL REFERENCES app.patient_devices (patient_device_id),
    ack_status TEXT NOT NULL CHECK (ack_status IN ('unacknowledged', 'acknowledged', 'resolved')),
    acknowledged_by BIGINT REFERENCES app.users (user_id),
    acknowledged_at TIMESTAMPTZ,
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_patient_device_acknowledgments_patient_device_id
    ON app.patient_device_acknowledgments (patient_device_id);
