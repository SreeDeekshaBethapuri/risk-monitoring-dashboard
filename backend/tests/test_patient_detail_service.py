from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from tests.helpers import make_sequenced_mock_connection

from app.services import patient_detail_service
from app.services.patient_detail_windows import PATIENT_DETAIL_BUCKET_INTERVALS

ANCHOR = datetime(2026, 7, 4, 20, 0, tzinfo=timezone.utc)
REFRESHED_AT = datetime(2026, 7, 4, 20, 5, tzinfo=timezone.utc)
BUCKET_1 = ANCHOR - timedelta(hours=6)
BUCKET_2 = ANCHOR
OBS_MILD = ANCHOR - timedelta(days=1)
OBS_SEVERE = ANCHOR - timedelta(hours=2)

PATIENT_ROW = (1, "Synthetic Patient 1", "SYN-DEV-0001", "active")
ANCHOR_ROW = (ANCHOR,)
METRIC_LATEST = {
    "hr": {
        "value": 80.0, "unit": "bpm", "severity": "stable", "trend": "up",
        "observed_at": ANCHOR.isoformat(), "percent_of_reference": None,
    },
}
SNAPSHOT_ROW = (METRIC_LATEST, 2.0, 0.42, "up", REFRESHED_AT)
STATS_ROWS = [("hr", 60.0, 95.0, 78.0, 65.0, 80.0)]
BUCKET_ROWS = [("hr", BUCKET_1, 76.0, "stable"), ("hr", BUCKET_2, 80.0, "stable")]
RISK_BUCKET_ROWS = [(BUCKET_1, 0.40), (BUCKET_2, 0.42)]
SYMPTOM_ROWS = [
    ("fatigue", 2.0, OBS_MILD, "mild"),
    ("fatigue", 4.5, OBS_SEVERE, "severe"),
]


def _happy_path_connection():
    return make_sequenced_mock_connection(
        fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW, SNAPSHOT_ROW],
        fetchall_side_effect=[STATS_ROWS, BUCKET_ROWS, RISK_BUCKET_ROWS, SYMPTOM_ROWS],
    )


def test_valid_request_returns_populated_response():
    conn = _happy_path_connection()
    with patch.object(patient_detail_service, "get_connection", return_value=conn):
        result = patient_detail_service.get_patient_detail(
            patient_device_id=1, window="24h", role="clinician", source="all", compare=None
        )

    assert result.patient.patient_device_id == "1"
    assert result.patient.display_name == "Synthetic Patient 1"
    assert result.patient.patient_code == "SYN-DEV-0001"

    assert result.window.key == "24h"
    assert result.window.label == "Last 24 hours"
    assert result.window.anchor_at == ANCHOR

    assert result.current_risk.score == 0.42
    assert result.current_risk.level == "mild"  # 0.30 <= 0.42 < 0.60
    assert result.current_risk.trend_label == "Increasing"
    assert result.current_risk.updated_at == REFRESHED_AT

    # All 8 metric keys present (source=all), even ones with no fact rows.
    assert len(result.metrics) == 8
    hr = next(m for m in result.metrics if m.metric_key == "hr")
    assert hr.current_value == 80.0
    assert hr.stats is not None
    assert hr.stats.min == 60.0
    assert hr.stats.max == 95.0
    assert len(hr.points) == 2
    co = next(m for m in result.metrics if m.metric_key == "co")
    assert co.stats is None
    assert co.points == []

    assert len(result.risk_timeline) == 2
    assert result.risk_timeline[-1].hover.metric_values["hr"].value == 80.0

    assert len(result.symptoms) == 1
    assert result.symptoms[0].name == "Fatigue"
    assert result.symptoms[0].severe_count == 1
    assert result.symptoms[0].low_none_count == 1
    assert result.symptoms[0].current_label == "Severe"  # latest reading (OBS_SEVERE) wins

    assert result.behavioral_summary is None


def test_patient_not_found_raises_404():
    conn = make_sequenced_mock_connection(fetchone_side_effect=[None])
    with patch.object(patient_detail_service, "get_connection", return_value=conn):
        with pytest.raises(HTTPException) as exc_info:
            patient_detail_service.get_patient_detail(
                patient_device_id=999999, window="24h", role="clinician", source="all", compare=None
            )

    assert exc_info.value.status_code == 404


def test_window_change_uses_matching_bucket_interval():
    conn = _happy_path_connection()
    with patch.object(patient_detail_service, "get_connection", return_value=conn):
        patient_detail_service.get_patient_detail(
            patient_device_id=1, window="7d", role="clinician", source="all", compare=None
        )

    cursor = conn.cursor.return_value
    # Call order: identity, anchor, snapshot, stats, buckets, risk, symptoms.
    bucket_call = cursor.execute.call_args_list[4]
    params = bucket_call.args[1]
    assert params["bucket_interval"] == PATIENT_DETAIL_BUCKET_INTERVALS["7d"]


def test_source_vitalstream_excludes_fitbit_metrics():
    conn = _happy_path_connection()
    with patch.object(patient_detail_service, "get_connection", return_value=conn):
        result = patient_detail_service.get_patient_detail(
            patient_device_id=1, window="24h", role="clinician", source="vitalstream", compare=None
        )

    keys = {m.metric_key for m in result.metrics}
    assert keys == {"hr", "sys_bp", "dia_bp", "map", "rr", "co"}


def test_source_symptoms_returns_empty_metrics_but_keeps_symptoms():
    # source=symptoms means metric_keys=[] up front, so the measurement
    # stats/buckets queries are skipped entirely (not just filtered) —
    # only 2 fetchall calls happen (risk buckets, symptom readings),
    # not 4.
    conn = make_sequenced_mock_connection(
        fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW, SNAPSHOT_ROW],
        fetchall_side_effect=[RISK_BUCKET_ROWS, SYMPTOM_ROWS],
    )
    with patch.object(patient_detail_service, "get_connection", return_value=conn):
        result = patient_detail_service.get_patient_detail(
            patient_device_id=1, window="24h", role="clinician", source="symptoms", compare=None
        )

    assert result.metrics == []
    assert result.filters.available_metrics == []
    assert len(result.symptoms) == 1


def test_invalid_compare_metric_key_raises_422():
    with pytest.raises(HTTPException) as exc_info:
        patient_detail_service.get_patient_detail(
            patient_device_id=1, window="24h", role="clinician", source="all", compare="not_a_real_metric"
        )

    assert exc_info.value.status_code == 422


def test_clinician_role_actions():
    conn = _happy_path_connection()
    with patch.object(patient_detail_service, "get_connection", return_value=conn):
        result = patient_detail_service.get_patient_detail(
            patient_device_id=1, window="24h", role="clinician", source="all", compare=None
        )

    keys = {a.key for a in result.role_actions}
    assert keys == {"comment", "acknowledge"}
    assert all(a.enabled is False for a in result.role_actions)


def test_research_ops_role_actions():
    conn = _happy_path_connection()
    with patch.object(patient_detail_service, "get_connection", return_value=conn):
        result = patient_detail_service.get_patient_detail(
            patient_device_id=1, window="24h", role="research_ops", source="all", compare=None
        )

    keys = {a.key for a in result.role_actions}
    assert keys == {"signal_explorer", "data_status"}
    assert all(a.enabled is False for a in result.role_actions)
