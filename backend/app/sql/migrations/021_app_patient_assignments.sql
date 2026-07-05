CREATE TABLE app.patient_assignments (
    patient_assignment_id BIGSERIAL PRIMARY KEY,
    patient_device_id BIGINT NOT NULL REFERENCES app.patient_devices (patient_device_id),
    user_id BIGINT NOT NULL REFERENCES app.users (user_id),
    role_context TEXT NOT NULL CHECK (role_context IN ('clinician', 'research_ops')),
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    unassigned_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_patient_assignments_patient_device_id
    ON app.patient_assignments (patient_device_id);
