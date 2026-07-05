from datetime import timedelta
from typing import Literal

WindowParam = Literal["6h", "12h", "24h", "72h", "7d", "14d", "all"]

WINDOW_KEY_MAP: dict[str, str] = {
    "6h": "latest_6h_patient_relative",
    "12h": "latest_12h_patient_relative",
    "24h": "latest_24h_patient_relative",
    "72h": "latest_72h_patient_relative",
    "7d": "latest_7d_patient_relative",
    "14d": "latest_14d_patient_relative",
    "all": "all_patient_relative",
}

WINDOW_DURATIONS: dict[str, timedelta | None] = {
    "6h": timedelta(hours=6),
    "12h": timedelta(hours=12),
    "24h": timedelta(hours=24),
    "72h": timedelta(hours=72),
    "7d": timedelta(days=7),
    "14d": timedelta(days=14),
    "all": None,
}
