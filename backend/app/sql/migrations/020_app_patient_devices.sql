-- Canonical patient identity table. Everything else hangs off
-- patient_device_id. patient_label is a de-identified display label —
-- never a real name.
CREATE TABLE app.patient_devices (
    patient_device_id BIGSERIAL PRIMARY KEY,
    patient_label TEXT NOT NULL,
    device_external_id TEXT,
    device_type TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
