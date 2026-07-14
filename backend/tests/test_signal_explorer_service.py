from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from tests.helpers import make_sequenced_mock_connection

from app.services import signal_explorer_service

ANCHOR = datetime(2026, 7, 6, 23, 0, tzinfo=timezone.utc)
PATIENT_ROW = (1, "Synthetic Patient 1", "SYN-DEV-0001", "active")
ANCHOR_ROW = (ANCHOR,)


def _connection(fetchone_side_effect=None, fetchall_side_effect=None):
    return make_sequenced_mock_connection(
        fetchone_side_effect=fetchone_side_effect, fetchall_side_effect=fetchall_side_effect
    )


def _call(**overrides):
    params = dict(
        patient_device_id=1,
        source="all",
        metrics=None,
        window=None,
        start=None,
        end=None,
        anchor_ts=None,
        pre_hours=48,
        post_hours=12,
        aggregation="auto",
        symptom_keys=None,
        symptom_threshold=4,
        symptom_gap_hours=36,
    )
    params.update(overrides)
    return signal_explorer_service.get_signal_explorer(**params)


# --- Validation that happens before any DB access ---------------------


def test_unknown_metric_key_raises_422_without_touching_db():
    with pytest.raises(HTTPException) as exc_info:
        _call(metrics="not_a_real_signal")
    assert exc_info.value.status_code == 422


def test_unknown_symptom_key_raises_422_without_touching_db():
    with pytest.raises(HTTPException) as exc_info:
        _call(symptom_keys="not_a_real_symptom")
    assert exc_info.value.status_code == 422


@pytest.mark.parametrize("behavioral_key", ["smoking", "alcohol", "medication_adherence"])
def test_behavioral_key_rejected_for_episode_computation(behavioral_key):
    with pytest.raises(HTTPException) as exc_info:
        _call(symptom_keys=behavioral_key)
    assert exc_info.value.status_code == 422
    assert "behavioral" in exc_info.value.detail.lower()


@pytest.mark.parametrize("threshold", [0, 6])
def test_invalid_symptom_threshold_rejected(threshold):
    with pytest.raises(HTTPException) as exc_info:
        _call(symptom_threshold=threshold)
    assert exc_info.value.status_code == 422


def test_invalid_symptom_gap_hours_rejected():
    with pytest.raises(HTTPException) as exc_info:
        _call(symptom_gap_hours=0)
    assert exc_info.value.status_code == 422


# --- Range-mode validation (pure, via _resolve_range) ------------------


def test_conflicting_range_modes_rejected():
    with pytest.raises(HTTPException) as exc_info:
        signal_explorer_service._resolve_range(
            ANCHOR, window="24h", start=ANCHOR - timedelta(hours=1), end=ANCHOR, anchor_ts=None,
            pre_hours=48, post_hours=12,
        )
    assert exc_info.value.status_code == 422


def test_absolute_mode_missing_end_rejected():
    with pytest.raises(HTTPException) as exc_info:
        signal_explorer_service._resolve_range(
            ANCHOR, window=None, start=ANCHOR - timedelta(hours=1), end=None, anchor_ts=None,
            pre_hours=48, post_hours=12,
        )
    assert exc_info.value.status_code == 422


def test_absolute_mode_missing_start_rejected():
    with pytest.raises(HTTPException) as exc_info:
        signal_explorer_service._resolve_range(
            ANCHOR, window=None, start=None, end=ANCHOR, anchor_ts=None, pre_hours=48, post_hours=12,
        )
    assert exc_info.value.status_code == 422


def test_absolute_mode_start_after_end_rejected():
    with pytest.raises(HTTPException) as exc_info:
        signal_explorer_service._resolve_range(
            ANCHOR, window=None, start=ANCHOR, end=ANCHOR - timedelta(hours=1), anchor_ts=None,
            pre_hours=48, post_hours=12,
        )
    assert exc_info.value.status_code == 422


def test_absolute_mode_requires_timezone_aware_timestamps():
    naive_start = datetime(2026, 7, 1, 0, 0)
    with pytest.raises(HTTPException) as exc_info:
        signal_explorer_service._resolve_range(
            ANCHOR, window=None, start=naive_start, end=ANCHOR, anchor_ts=None, pre_hours=48, post_hours=12,
        )
    assert exc_info.value.status_code == 422


def test_absolute_mode_excessive_span_rejected():
    start = ANCHOR - timedelta(days=200)
    with pytest.raises(HTTPException) as exc_info:
        signal_explorer_service._resolve_range(
            ANCHOR, window=None, start=start, end=ANCHOR, anchor_ts=None, pre_hours=48, post_hours=12,
        )
    assert exc_info.value.status_code == 422


def test_valid_absolute_mode_resolves_exact_range():
    start = ANCHOR - timedelta(days=3)
    end = ANCHOR
    range_mode, resolved_start, resolved_end, origin = signal_explorer_service._resolve_range(
        ANCHOR, window=None, start=start, end=end, anchor_ts=None, pre_hours=48, post_hours=12,
    )
    assert range_mode == "absolute"
    assert resolved_start == start
    assert resolved_end == end
    assert origin is None


def test_anchor_mode_requires_timezone_aware_anchor():
    naive_anchor = datetime(2026, 7, 1, 0, 0)
    with pytest.raises(HTTPException):
        signal_explorer_service._resolve_range(
            ANCHOR, window=None, start=None, end=None, anchor_ts=naive_anchor, pre_hours=48, post_hours=12,
        )


def test_anchor_mode_pre_hours_must_be_positive():
    with pytest.raises(HTTPException):
        signal_explorer_service._resolve_range(
            ANCHOR, window=None, start=None, end=None, anchor_ts=ANCHOR, pre_hours=0, post_hours=12,
        )


def test_anchor_mode_post_hours_zero_is_allowed():
    range_mode, resolved_start, resolved_end, origin = signal_explorer_service._resolve_range(
        ANCHOR, window=None, start=None, end=None, anchor_ts=ANCHOR, pre_hours=6, post_hours=0,
    )
    assert range_mode == "anchor_relative"
    assert resolved_end == ANCHOR


def test_anchor_mode_range_arithmetic():
    range_mode, resolved_start, resolved_end, origin = signal_explorer_service._resolve_range(
        ANCHOR, window=None, start=None, end=None, anchor_ts=ANCHOR, pre_hours=6, post_hours=3,
    )
    assert range_mode == "anchor_relative"
    assert resolved_start == ANCHOR - timedelta(hours=6)
    assert resolved_end == ANCHOR + timedelta(hours=3)
    assert origin == ANCHOR


def test_default_mode_falls_back_to_24h_patient_relative_window():
    range_mode, resolved_start, resolved_end, origin = signal_explorer_service._resolve_range(
        ANCHOR, window=None, start=None, end=None, anchor_ts=None, pre_hours=48, post_hours=12,
    )
    assert range_mode == "window"
    assert resolved_start == ANCHOR - timedelta(hours=24)
    assert resolved_end == ANCHOR
    assert origin is None


# --- select_resolution (pure) ------------------------------------------


def test_select_resolution_explicit_aggregation_is_honored_when_within_limits():
    name, interval, warnings = signal_explorer_service.select_resolution(
        "hourly", timedelta(hours=24), lane_count=1, raw_counts_by_lane={}
    )
    assert name == "hourly"
    assert interval == timedelta(hours=1)
    assert warnings == []


def test_select_resolution_explicit_raw_downgrades_when_over_limit():
    name, interval, warnings = signal_explorer_service.select_resolution(
        "raw", timedelta(hours=24), lane_count=1, raw_counts_by_lane={"hr": 6000}
    )
    assert name != "raw"
    assert interval is not None
    assert len(warnings) == 1


def test_select_resolution_auto_picks_raw_for_small_dense_request():
    name, interval, warnings = signal_explorer_service.select_resolution(
        "auto", timedelta(hours=1), lane_count=1, raw_counts_by_lane={"hr": 10}
    )
    assert name == "raw"
    assert interval is None


def test_select_resolution_auto_never_selects_unsafe_raw():
    name, interval, warnings = signal_explorer_service.select_resolution(
        "auto", timedelta(hours=1), lane_count=1, raw_counts_by_lane={"hr": 999999}
    )
    assert name != "raw"


def test_select_resolution_auto_escalates_for_wide_range():
    # A realistically dense 90-day series (e.g. hourly-ish native
    # sampling) would return tens of thousands of raw points -- auto
    # must escalate well past raw/1m/5m/20m/hourly for a range this wide.
    name, interval, warnings = signal_explorer_service.select_resolution(
        "auto", timedelta(days=90), lane_count=1, raw_counts_by_lane={"hr": 130000}
    )
    # ceil(90d / 3h) = 720 <= 900-point target, so "3h" is the finest
    # rung that satisfies the budget for this duration/lane_count.
    assert name in ("3h", "6h", "daily")


def test_select_resolution_auto_considers_lane_count():
    # Same duration, but many lanes should push toward a coarser
    # resolution than a single lane would need.
    single_lane_name, _, _ = signal_explorer_service.select_resolution(
        "auto", timedelta(days=7), lane_count=1, raw_counts_by_lane={}
    )
    many_lanes_name, _, _ = signal_explorer_service.select_resolution(
        "auto", timedelta(days=7), lane_count=50, raw_counts_by_lane={}
    )
    single_idx = signal_explorer_service.RESOLUTION_NAMES.index(single_lane_name)
    many_idx = signal_explorer_service.RESOLUTION_NAMES.index(many_lanes_name)
    assert many_idx >= single_idx


# --- End-to-end service behavior (DB-mocked) ----------------------------


def test_patient_not_found_raises_404():
    conn = _connection(fetchone_side_effect=[None])
    with patch.object(signal_explorer_service, "get_connection", return_value=conn):
        with pytest.raises(HTTPException) as exc_info:
            _call(patient_device_id=999999)
    assert exc_info.value.status_code == 404


def test_empty_metrics_returns_empty_lanes_but_available_metrics_populated():
    conn = _connection(fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW])
    with patch.object(signal_explorer_service, "get_connection", return_value=conn):
        result = _call(source="vitalstream", metrics=None)
    assert result.lanes == []
    assert len(result.available_metrics) == 13
    assert result.range_mode == "window"
    assert result.resolution_used == "raw"  # zero lanes -> trivially fits raw


def test_explicit_window_mode():
    conn = _connection(fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW])
    with patch.object(signal_explorer_service, "get_connection", return_value=conn):
        result = _call(window="7d")
    assert result.range_mode == "window"
    assert result.resolved_start == ANCHOR - timedelta(days=7)
    assert result.resolved_end == ANCHOR


def test_valid_absolute_mode_end_to_end():
    start = ANCHOR - timedelta(days=2)
    end = ANCHOR
    conn = _connection(fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW])
    with patch.object(signal_explorer_service, "get_connection", return_value=conn):
        result = _call(start=start, end=end, aggregation="hourly")
    assert result.range_mode == "absolute"
    assert result.resolved_start == start
    assert result.resolved_end == end
    assert result.resolution_used == "hourly"
    assert result.bucket_seconds == 3600


def test_valid_anchor_mode_end_to_end_and_bucket_origin():
    anchor_ts = ANCHOR - timedelta(hours=10)
    bucket_row = [("hr", anchor_ts, 70.0, 65.0, 75.0, 3)]
    conn = _connection(fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW], fetchall_side_effect=[bucket_row])
    with patch.object(signal_explorer_service, "get_connection", return_value=conn):
        result = _call(
            source="vitalstream", metrics="hr", anchor_ts=anchor_ts, pre_hours=6, post_hours=3, aggregation="hourly"
        )
    assert result.range_mode == "anchor_relative"
    assert result.resolved_start == anchor_ts - timedelta(hours=6)
    assert result.resolved_end == anchor_ts + timedelta(hours=3)
    assert result.anchor_ts == anchor_ts

    cursor = conn.cursor.return_value
    bucket_call = cursor.execute.call_args_list[-1]
    assert bucket_call.args[1]["origin"] == anchor_ts


def test_window_mode_uses_stable_epoch_bucket_origin():
    bucket_row = [("hr", ANCHOR, 70.0, 65.0, 75.0, 3)]
    conn = _connection(fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW], fetchall_side_effect=[bucket_row])
    with patch.object(signal_explorer_service, "get_connection", return_value=conn):
        _call(source="vitalstream", metrics="hr", window="24h", aggregation="hourly")

    cursor = conn.cursor.return_value
    bucket_call = cursor.execute.call_args_list[-1]
    assert bucket_call.args[1]["origin"] == signal_explorer_service.STABLE_BUCKET_ORIGIN


def test_mixed_vitalstream_fitbit_symptom_lanes():
    vs_rows = [("hr", ANCHOR, 70.0, 65.0, 75.0, 3)]
    fb_rows = [("steps", ANCHOR, 5000.0, 4000.0, 6000.0, 3)]
    sy_rows = [("fatigue", ANCHOR, 3.0, 2.0, 4.0, 3)]
    conn = _connection(
        fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW], fetchall_side_effect=[vs_rows, fb_rows, sy_rows]
    )
    with patch.object(signal_explorer_service, "get_connection", return_value=conn):
        result = _call(source="all", metrics="hr,steps,fatigue", aggregation="hourly")

    assert [lane.metric_key for lane in result.lanes] == ["hr", "steps", "fatigue"]
    assert result.lanes[0].source == "vitalstream"
    assert result.lanes[1].source == "fitbit"
    assert result.lanes[2].group == "Symptoms"


def test_symptom_only_request_returns_observations_and_periods_without_lanes():
    t0 = ANCHOR - timedelta(hours=48)
    sy_rows = [
        ("fatigue", t0, 4.0),
        ("fatigue", t0 + timedelta(hours=24), 5.0),
        ("fatigue", t0 + timedelta(hours=48), 2.0),
    ]
    conn = _connection(fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW], fetchall_side_effect=[sy_rows])
    with patch.object(signal_explorer_service, "get_connection", return_value=conn):
        result = _call(
            metrics=None, symptom_keys="fatigue", symptom_threshold=4, symptom_gap_hours=36, window="all"
        )

    assert result.lanes == []
    assert len(result.symptom_observations) == 3
    assert result.symptom_observations[0].elevated is True
    assert result.symptom_observations[-1].elevated is False
    assert len(result.elevated_symptom_periods) == 1
    assert result.elevated_symptom_periods[0].symptom_key == "fatigue"
    assert result.elevated_symptom_periods[0].reading_count == 2


def test_explicit_raw_aggregation_downgrades_when_over_raw_point_limit():
    count_rows = [("hr", 6000)]
    bucket_rows = [("hr", ANCHOR, 70.0, 65.0, 75.0, 3)]
    conn = _connection(
        fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW], fetchall_side_effect=[count_rows, bucket_rows]
    )
    with patch.object(signal_explorer_service, "get_connection", return_value=conn):
        result = _call(source="vitalstream", metrics="hr", aggregation="raw", window="24h")

    assert result.resolution_used != "raw"
    assert result.aggregation_requested == "raw"
    assert len(result.warnings) == 1
    assert "downgraded" in result.warnings[0]


def test_auto_aggregation_reports_resolution_used():
    count_rows = [("hr", 5)]
    raw_rows = [("hr", ANCHOR, 70.0)]
    conn = _connection(
        fetchone_side_effect=[PATIENT_ROW, ANCHOR_ROW], fetchall_side_effect=[count_rows, raw_rows]
    )
    with patch.object(signal_explorer_service, "get_connection", return_value=conn):
        result = _call(source="vitalstream", metrics="hr", aggregation="auto", window="24h")

    assert result.aggregation_requested == "auto"
    assert result.resolution_used == "raw"
    assert result.bucket_seconds is None
