from app.db import get_connection
from app.schemas.dashboard import HoverResponse
from app.services.dashboard_windows import WINDOW_KEY_MAP

# label/unit/normal range per metric. hr, sys_bp ("bp"), map, rr, co,
# steps, sleep_hours thresholds/ranges are lifted directly from the
# prototype's getStatus() severity function. dia_bp has no prototype
# equivalent (the prototype only tracks a single combined "bp") — its
# normal range is a generic textbook placeholder, not model-derived.
METRIC_META: dict[str, dict[str, object]] = {
    "hr": {"label": "Heart Rate", "unit": "bpm", "normal_min": 60, "normal_max": 95},
    "sys_bp": {"label": "Systolic BP", "unit": "mmHg", "normal_min": 90, "normal_max": 130},
    "dia_bp": {"label": "Diastolic BP", "unit": "mmHg", "normal_min": 60, "normal_max": 80},
    "map": {"label": "MAP", "unit": "mmHg", "normal_min": 70, "normal_max": 95},
    "rr": {"label": "Resp. Rate", "unit": "br/min", "normal_min": 12, "normal_max": 18},
    "co": {"label": "Cardiac Output", "unit": "L/min", "normal_min": 4.0, "normal_max": 8.5},
    "steps": {"label": "Steps", "unit": "steps", "normal_min": 3500, "normal_max": None},
    "sleep_hours": {"label": "Sleep", "unit": "h", "normal_min": 6.5, "normal_max": None},
}


def _trend(series_values: list[float]) -> str | None:
    if not series_values:
        return None
    if len(series_values) < 2:
        return "stable"
    first, last = series_values[0], series_values[-1]
    diff = last - first
    threshold = max(abs(first) * 0.03, 0.5)
    if diff > threshold:
        return "up"
    if diff < -threshold:
        return "down"
    return "stable"


def _comparison_text(baseline_value: float | None, current_value: float | None) -> str | None:
    if baseline_value is None or current_value is None or baseline_value == 0:
        return None
    pct = (current_value / baseline_value) * 100
    return f"{pct:.0f}% of baseline"


def get_metric_hover(window: str, patient_device_id: int, metric_key: str) -> HoverResponse:
    """Read hover detail from derived.dashboard_metric_hover_snapshot only."""
    window_key = WINDOW_KEY_MAP[window]

    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT min_value, max_value, avg_value, latest_value,
                       points, refreshed_at,
                       derived.metric_severity(metric_key, latest_value) AS severity
                FROM derived.dashboard_metric_hover_snapshot
                WHERE patient_device_id = %s AND window_key = %s AND metric_key = %s
                """,
                (patient_device_id, window_key, metric_key),
            )
            row = cur.fetchone()
    finally:
        conn.close()

    if row is None:
        return HoverResponse(
            status="not_found",
            message=(
                "No hover snapshot found for this patient/window/metric. Run "
                "backend/app/sql/refresh/refresh_dashboard_metric_hover_snapshot.sql, "
                "or this patient has no data for this metric in this window."
            ),
            patient_device_id=str(patient_device_id),
            window_key=window_key,
            metric_key=metric_key,
        )

    min_value, max_value, avg_value, latest_value, points, refreshed_at, severity = row
    points = points or []
    series_values = [float(p["v"]) for p in points]
    series_timestamps = [p["t"] for p in points]

    baseline_value = series_values[0] if series_values else None
    current_value = float(latest_value) if latest_value is not None else None
    meta = METRIC_META.get(metric_key, {"label": metric_key, "unit": None, "normal_min": None, "normal_max": None})

    return HoverResponse(
        status="ok",
        message=f"Loaded hover data for {metric_key}.",
        patient_device_id=str(patient_device_id),
        window_key=window_key,
        metric_key=metric_key,
        label=meta["label"],
        unit=meta["unit"],
        current_value=current_value,
        min_value=float(min_value) if min_value is not None else None,
        max_value=float(max_value) if max_value is not None else None,
        avg_value=float(avg_value) if avg_value is not None else None,
        baseline_value=baseline_value,
        severity=severity,
        trend=_trend(series_values),
        normal_min=meta["normal_min"],
        normal_max=meta["normal_max"],
        series_values=series_values,
        series_timestamps=series_timestamps,
        comparison_text=_comparison_text(baseline_value, current_value),
        refreshed_at=refreshed_at,
    )
