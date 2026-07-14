from datetime import timedelta
from typing import Literal

# Separate vocabulary from PATIENT_DETAIL_BUCKET_INTERVALS (patient_detail_windows.py)
# — Signals lets the user pick the bucket size directly rather than
# deriving it from the window, and "raw" (no bucketing) is a valid
# choice here that Overview's graphs don't offer.
SignalAggregationParam = Literal["raw", "5m", "20m", "hourly", "daily"]

SIGNAL_AGGREGATION_BUCKET_INTERVALS: dict[str, timedelta | None] = {
    "raw": None,
    "5m": timedelta(minutes=5),
    "20m": timedelta(minutes=20),
    "hourly": timedelta(hours=1),
    "daily": timedelta(days=1),
}
