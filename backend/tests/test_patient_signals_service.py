from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from unittest.mock import patch

from tests.helpers import make_sequenced_mock_connection

from app.services import patient_signals_service
from app.services.signal_aggregation import SIGNAL_AGGREGATION_BUCKET_INTERVALS

ANCHOR = datetime(2026, 7, 6, 23, 0, tzinfo=timezone.utc)
T1 = ANCHOR - timedelta(hours=2)
T2 = ANCHOR

PATIENT_ROW = (1, "Synthetic Patient 1", "SYN-DEV-0001", "active")
ANCHOR_ROW = (ANCHOR,)
RAW_ROWS = [
    ("hr", T1, 60.0),
    ("hr", T2, 62.0),
    ("sys", T1, 120.0),
    ("sys", T2, 122.0),
]
BUCKET_ROWS = [
    ("hr", T1, 61.0, 60.0, 62.0, 2),
]


def _connection(fetchall_side_effect=None):
    return make_sequenced_mock_connection(
        fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW],
        fetchall_side_effect=fetchall_side_effect,
    )


def test_valid_request_with_metrics_returns_series():
    conn = _connection(fetchall_side_effect=[RAW_ROWS])
    with patch.object(patient_signals_service, "get_connection", return_value=conn):
        result = patient_signals_service.get_patient_signals(
            patient_device_id=1, source="vitalstream", window="24h", aggregation="raw", metrics="hr,sys"
        )

    assert result.patient_device_id == "1"
    assert len(result.series) == 2
    hr = next(s for s in result.series if s.metric_key == "hr")
    assert hr.label == "Heart Rate"
    assert hr.unit == "bpm"
    assert len(hr.points) == 2
    assert hr.points[0].value == 60.0
    assert hr.stats.latest == 62.0
    assert hr.stats.count == 2
    assert result.risk_timeline == []


def test_patient_not_found_raises_404():
    conn = make_sequenced_mock_connection(fetchone_side_effect=[None])
    with patch.object(patient_signals_service, "get_connection", return_value=conn):
        with pytest.raises(HTTPException) as exc_info:
            patient_signals_service.get_patient_signals(
                patient_device_id=999999, source="vitalstream", window="24h", aggregation="raw", metrics=None
            )

    assert exc_info.value.status_code == 404


def test_zero_metrics_returns_available_metrics_and_empty_series():
    # No `metrics` param — this is the Signals tab's default load state
    # (nothing plotted). available_metrics must still be fully
    # populated so the selector panel can render; series must be
    # empty, and no bucket/raw query should even run (zero fetchall
    # calls expected, only the identity + anchor fetchone calls).
    conn = _connection(fetchall_side_effect=[])
    with patch.object(patient_signals_service, "get_connection", return_value=conn):
        result = patient_signals_service.get_patient_signals(
            patient_device_id=1, source="vitalstream", window="24h", aggregation="raw", metrics=None
        )

    assert result.series == []
    assert len(result.available_metrics) == 13
    keys = {m.metric_key for m in result.available_metrics}
    assert "ms" not in keys
    assert "ts" not in keys
    assert {"hr", "sys", "dia", "map", "resp", "co", "bv", "ibi", "lvet", "sv", "ci", "svi", "as"} == keys


def test_bucketed_aggregation_uses_matching_bucket_interval():
    conn = _connection(fetchall_side_effect=[BUCKET_ROWS])
    with patch.object(patient_signals_service, "get_connection", return_value=conn):
        result = patient_signals_service.get_patient_signals(
            patient_device_id=1, source="vitalstream", window="24h", aggregation="hourly", metrics="hr"
        )

    cursor = conn.cursor.return_value
    bucket_call = cursor.execute.call_args_list[-1]
    params = bucket_call.args[1]
    assert params["bucket_interval"] == SIGNAL_AGGREGATION_BUCKET_INTERVALS["hourly"]

    hr = result.series[0]
    assert hr.points[0].min == 60.0
    assert hr.points[0].max == 62.0
    assert hr.points[0].count == 2
    assert hr.stats.count == 2


def test_invalid_metric_key_raises_422():
    with pytest.raises(HTTPException) as exc_info:
        patient_signals_service.get_patient_signals(
            patient_device_id=1, source="vitalstream", window="24h", aggregation="raw", metrics="not_a_real_signal"
        )

    assert exc_info.value.status_code == 422


def test_fitbit_source_returns_series_from_measurement_facts():
    fitbit_rows = [("steps", T1, 5000.0), ("steps", T2, 6000.0)]
    conn = _connection(fetchall_side_effect=[fitbit_rows])
    with patch.object(patient_signals_service, "get_connection", return_value=conn):
        result = patient_signals_service.get_patient_signals(
            patient_device_id=1, source="fitbit", window="24h", aggregation="raw", metrics="steps"
        )

    assert len(result.series) == 1
    steps = result.series[0]
    assert steps.label == "Steps"
    assert steps.points[0].value == 5000.0
    assert steps.stats.count == 2

    keys = {m.metric_key for m in result.available_metrics}
    assert len(keys) == 13
    assert keys == {
        "calories", "distance", "elevation", "floors", "heart_rate", "heart_rate_summary",
        "minutesFairlyActive", "minutesLightlyActive", "minutesSedentary", "minutesVeryActive",
        "sleep", "sleep_summary", "steps",
    }


def test_symptoms_source_returns_series_and_includes_behavioral_group():
    symptom_rows = [("fatigue", T1, 3.0), ("fatigue", T2, 5.0)]
    conn = _connection(fetchall_side_effect=[symptom_rows])
    with patch.object(patient_signals_service, "get_connection", return_value=conn):
        result = patient_signals_service.get_patient_signals(
            patient_device_id=1, source="symptoms", window="24h", aggregation="raw", metrics="fatigue"
        )

    assert len(result.series) == 1
    fatigue = result.series[0]
    assert fatigue.label == "Fatigue"
    assert fatigue.points[-1].value == 5.0

    keys = {m.metric_key for m in result.available_metrics}
    assert len(keys) == 17  # 14 symptoms + 3 behavioral
    assert {"medication_adherence", "smoking", "alcohol"} <= keys
    behavioral = [m for m in result.available_metrics if m.group == "Behavioral"]
    assert {m.metric_key for m in behavioral} == {"medication_adherence", "smoking", "alcohol"}


def test_all_source_returns_every_signal_across_sources():
    conn = _connection(fetchall_side_effect=[])
    with patch.object(patient_signals_service, "get_connection", return_value=conn):
        result = patient_signals_service.get_patient_signals(
            patient_device_id=1, source="all", window="24h", aggregation="raw", metrics=None
        )

    assert len(result.available_metrics) == 43
