from datetime import timedelta
from typing import Literal

# Deliberately a different vocabulary from app/services/dashboard_windows.py
# (which has 6h/12h, no 48h) — the patient detail page is a separate
# investigation view with its own window choices, computed live from
# facts rather than from the precomputed landing snapshot.
PatientDetailWindowParam = Literal["24h", "48h", "72h", "7d", "14d", "all"]

PATIENT_DETAIL_WINDOW_DURATIONS: dict[str, timedelta | None] = {
    "24h": timedelta(hours=24),
    "48h": timedelta(hours=48),
    "72h": timedelta(hours=72),
    "7d": timedelta(days=7),
    "14d": timedelta(days=14),
    "all": None,
}

# Downsampling bucket width per window, per the plan: 24h->30min,
# 48h->1h, 72h->3h, 7d->6h, 14d->12h, all->1 day.
PATIENT_DETAIL_BUCKET_INTERVALS: dict[str, timedelta] = {
    "24h": timedelta(minutes=30),
    "48h": timedelta(hours=1),
    "72h": timedelta(hours=3),
    "7d": timedelta(hours=6),
    "14d": timedelta(hours=12),
    "all": timedelta(days=1),
}

PATIENT_DETAIL_WINDOW_LABELS: dict[str, str] = {
    "24h": "Last 24 hours",
    "48h": "Last 48 hours",
    "72h": "Last 72 hours",
    "7d": "Last 7 days",
    "14d": "Last 14 days",
    "all": "All available data",
}
