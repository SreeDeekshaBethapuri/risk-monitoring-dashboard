from datetime import datetime, timezone
from unittest.mock import patch

from tests.helpers import make_mock_connection

from app.services import hover_service

REFRESHED_AT = datetime(2026, 7, 1, 14, 0, tzinfo=timezone.utc)
PATIENT_DEVICE_ID = 1
UNKNOWN_PATIENT_DEVICE_ID = 999

# columns: min_value, max_value, avg_value, latest_value, points, refreshed_at, severity
# severity is computed by derived.metric_severity() in the real query;
# the mock just returns what that function would produce for hr=78 (stable).
HOVER_ROW = (
    60, 90, 75, 78,
    [
        {"t": "2026-07-01T00:00:00+00:00", "v": 70},
        {"t": "2026-07-01T06:00:00+00:00", "v": 78},
    ],
    REFRESHED_AT,
    "stable",
)


def test_valid_hover_request_returns_computed_fields():
    conn = make_mock_connection(fetchone_return=HOVER_ROW)
    with patch.object(hover_service, "get_connection", return_value=conn):
        result = hover_service.get_metric_hover(
            window="24h", patient_device_id=PATIENT_DEVICE_ID, metric_key="hr"
        )

    assert result.status == "ok"
    assert result.patient_device_id == str(PATIENT_DEVICE_ID)
    assert result.window_key == "latest_24h_patient_relative"
    assert result.metric_key == "hr"
    assert result.label == "Heart Rate"
    assert result.unit == "bpm"
    assert result.current_value == 78
    assert result.min_value == 60
    assert result.max_value == 90
    assert result.avg_value == 75
    assert result.baseline_value == 70
    assert result.severity == "stable"
    assert result.trend == "up"
    assert result.series_values == [70, 78]
    assert result.comparison_text == "111% of baseline"
    assert result.refreshed_at == REFRESHED_AT


def test_missing_hover_result_returns_not_found():
    conn = make_mock_connection(fetchone_return=None)
    with patch.object(hover_service, "get_connection", return_value=conn):
        result = hover_service.get_metric_hover(
            window="24h", patient_device_id=UNKNOWN_PATIENT_DEVICE_ID, metric_key="hr"
        )

    assert result.status == "not_found"
    assert result.patient_device_id == str(UNKNOWN_PATIENT_DEVICE_ID)
    assert result.metric_key == "hr"
    assert "refresh" in result.message.lower()
    assert result.current_value is None
    assert result.series_values == []
