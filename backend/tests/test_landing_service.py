from datetime import datetime, timezone
from unittest.mock import patch

from tests.helpers import make_mock_connection

from app.services import landing_service

T0 = datetime(2026, 7, 1, 12, 0, tzinfo=timezone.utc)
T1 = datetime(2026, 7, 1, 13, 0, tzinfo=timezone.utc)
T2 = datetime(2026, 7, 1, 14, 0, tzinfo=timezone.utc)

# columns: patient_device_id, patient_label, window_key, metrics,
# symptom_score, symptom_summary, symptom_items, risk_score, risk_trend,
# anchor_observed_at, refreshed_at, ack_status, acknowledged_by,
# acknowledged_at, ack_comment
HR_METRIC = {
    "value": 70, "unit": "bpm", "severity": "stable", "trend": "up",
    "observed_at": T0.isoformat(), "percent_of_reference": None,
}
STEPS_METRIC = {
    "value": 5000, "unit": "steps", "severity": "stable", "trend": "down",
    "observed_at": T0.isoformat(), "percent_of_reference": 92,
}

ROW_CRITICAL = (
    1, "Synthetic Patient 1", "latest_24h_patient_relative", {"hr": HR_METRIC, "steps": STEPS_METRIC},
    2.0, {"severe": 0, "moderate": 1, "mild": 0},
    [{"symptom_key": "fatigue", "score": 2.0, "severity": "moderate", "observed_at": T0.isoformat()}],
    0.9, "up", T0, T0, "unacknowledged", None, None, None,
)
ROW_MILD = (
    2, "Synthetic Patient 2", "latest_24h_patient_relative", {"hr": HR_METRIC, "sleep_hours": STEPS_METRIC},
    None, {"severe": 0, "moderate": 0, "mild": 0}, [],
    0.5, "down", T1, T1, "acknowledged", 42, T1, "seen",
)
ROW_STABLE = (
    3, "Alpha Patient", "latest_24h_patient_relative", {},
    None, {"severe": 0, "moderate": 0, "mild": 0}, [],
    0.05, None, T2, T2, None, None, None, None,
)


def _call(**overrides):
    kwargs = dict(window="24h", risk="all", sort="risk", search=None, source="all", role="clinician")
    kwargs.update(overrides)
    return landing_service.get_landing_data(**kwargs)


def test_valid_landing_request_returns_mapped_patients():
    conn = make_mock_connection(fetchall_return=[ROW_CRITICAL, ROW_MILD, ROW_STABLE])
    with patch.object(landing_service, "get_connection", return_value=conn):
        result = _call()

    assert result.status == "ok"
    assert len(result.patients) == 3
    first = next(p for p in result.patients if p.patient_device_id == "1")
    assert first.patient_label == "Synthetic Patient 1"
    assert first.risk_score == 0.9
    assert first.risk_level == "critical"
    assert first.risk_trend == "up"
    assert first.metric_latest == {"hr": HR_METRIC, "steps": STEPS_METRIC}
    assert first.symptom_summary == {"severe": 0, "moderate": 1, "mild": 0}
    assert first.symptom_items == [
        {"symptom_key": "fatigue", "score": 2.0, "severity": "moderate", "observed_at": T0.isoformat()}
    ]
    assert first.ack_status == "unacknowledged"

    second = next(p for p in result.patients if p.patient_device_id == "2")
    assert second.acknowledged_by == "42"
    assert second.ack_comment == "seen"


def test_empty_landing_result_tells_caller_to_refresh():
    conn = make_mock_connection(fetchall_return=[])
    with patch.object(landing_service, "get_connection", return_value=conn):
        result = _call()

    assert result.status == "ok"
    assert result.patients == []
    assert "refresh" in result.message.lower()


def test_risk_filter_keeps_only_matching_bucket():
    conn = make_mock_connection(fetchall_return=[ROW_CRITICAL, ROW_MILD, ROW_STABLE])
    with patch.object(landing_service, "get_connection", return_value=conn):
        result = _call(risk="critical")

    assert [p.patient_device_id for p in result.patients] == ["1"]


def test_search_filter_matches_patient_label_case_insensitively():
    conn = make_mock_connection(fetchall_return=[ROW_CRITICAL, ROW_MILD, ROW_STABLE])
    with patch.object(landing_service, "get_connection", return_value=conn):
        result = _call(search="alpha")

    assert [p.patient_device_id for p in result.patients] == ["3"]


def test_sort_risk_orders_critical_before_mild_before_stable():
    # Feed rows out of severity order to prove sorting actually reorders them.
    conn = make_mock_connection(fetchall_return=[ROW_STABLE, ROW_CRITICAL, ROW_MILD])
    with patch.object(landing_service, "get_connection", return_value=conn):
        result = _call(sort="risk")

    assert [p.patient_device_id for p in result.patients] == ["1", "2", "3"]


def test_clinician_actions_match_spec():
    conn = make_mock_connection(fetchall_return=[ROW_CRITICAL])
    with patch.object(landing_service, "get_connection", return_value=conn):
        result = _call(role="clinician")

    actions = result.patients[0].actions
    assert actions.can_view_details is True
    assert actions.can_comment is True
    assert actions.can_acknowledge is True
    assert actions.can_open_signal_explorer is False
    assert actions.can_view_data_status is False


def test_research_ops_actions_match_spec():
    conn = make_mock_connection(fetchall_return=[ROW_CRITICAL])
    with patch.object(landing_service, "get_connection", return_value=conn):
        result = _call(role="research_ops")

    actions = result.patients[0].actions
    assert actions.can_view_details is True
    assert actions.can_comment is False
    assert actions.can_acknowledge is False
    assert actions.can_open_signal_explorer is True
    assert actions.can_view_data_status is True
