from datetime import datetime, timedelta, timezone

import pytest

from app.services.symptom_episodes import (
    DEFAULT_GAP_TOLERANCE,
    DEFAULT_THRESHOLD,
    compute_elevated_symptom_periods,
)

T0 = datetime(2026, 7, 1, 0, 0, tzinfo=timezone.utc)


def at(hours: float) -> datetime:
    return T0 + timedelta(hours=hours)


def test_empty_input_returns_no_periods():
    assert compute_elevated_symptom_periods("fatigue", "Fatigue", []) == []


def test_single_below_threshold_reading_returns_no_periods():
    readings = [(at(0), 3)]
    assert compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4) == []


def test_single_reading_at_threshold_is_elevated():
    readings = [(at(0), 4)]
    periods = compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4)
    assert len(periods) == 1
    assert periods[0].reading_count == 1
    assert periods[0].first_elevated_at == at(0)
    assert periods[0].last_elevated_at == at(0)


def test_single_reading_above_threshold_is_elevated():
    readings = [(at(0), 5)]
    periods = compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4)
    assert len(periods) == 1


def test_score_3_not_elevated_at_threshold_4():
    readings = [(at(0), 3)]
    assert compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4) == []


def test_score_4_is_elevated():
    readings = [(at(0), 4)]
    periods = compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4)
    assert len(periods) == 1


def test_score_5_is_elevated():
    readings = [(at(0), 5)]
    periods = compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4)
    assert len(periods) == 1


def test_threshold_override_makes_lower_scores_elevated():
    readings = [(at(0), 2)]
    assert compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4) == []
    periods = compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=2)
    assert len(periods) == 1


def test_consecutive_daily_elevated_readings_grouped_with_36h_tolerance():
    # Matches the repo's actual daily symptom-survey cadence.
    readings = [(at(0), 4), (at(24), 5), (at(48), 4)]
    periods = compute_elevated_symptom_periods(
        "fatigue", "Fatigue", readings, threshold=4, gap_tolerance=timedelta(hours=36)
    )
    assert len(periods) == 1
    assert periods[0].reading_count == 3
    assert periods[0].first_elevated_at == at(0)
    assert periods[0].last_elevated_at == at(48)


def test_48_hour_gap_splits_periods_at_default_tolerance():
    readings = [(at(0), 4), (at(48), 4)]
    periods = compute_elevated_symptom_periods(
        "fatigue", "Fatigue", readings, threshold=4, gap_tolerance=DEFAULT_GAP_TOLERANCE
    )
    assert len(periods) == 2
    assert periods[0].last_elevated_at == at(0)
    assert periods[1].first_elevated_at == at(48)


def test_below_threshold_reading_splits_two_elevated_readings_within_tolerance():
    # Both elevated readings are only 2h apart (well within a 36h
    # tolerance), but the below-threshold reading between them must
    # still force a split (rule 4).
    readings = [(at(0), 4), (at(1), 2), (at(2), 4)]
    periods = compute_elevated_symptom_periods(
        "fatigue", "Fatigue", readings, threshold=4, gap_tolerance=timedelta(hours=36)
    )
    assert len(periods) == 2
    assert periods[0].reading_count == 1
    assert periods[1].reading_count == 1


def test_peak_value_is_the_maximum_score_in_the_period():
    readings = [(at(0), 4), (at(1), 5), (at(2), 4)]
    periods = compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4)
    assert periods[0].peak_score == 5
    assert periods[0].peak_at == at(1)


def test_earliest_timestamp_wins_a_peak_tie():
    readings = [(at(0), 5), (at(1), 5), (at(2), 4)]
    periods = compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4)
    assert periods[0].peak_score == 5
    assert periods[0].peak_at == at(0)


def test_reading_count_counts_elevated_readings_only():
    readings = [(at(0), 4), (at(1), 2), (at(2), 5), (at(3), 4)]
    periods = compute_elevated_symptom_periods(
        "fatigue", "Fatigue", readings, threshold=4, gap_tolerance=timedelta(hours=36)
    )
    # (at(0),4) alone [below-threshold at(1) splits] then (at(2),5)+(at(3),4) grouped.
    assert len(periods) == 2
    assert periods[0].reading_count == 1
    assert periods[1].reading_count == 2


def test_open_period_flagged_at_range_end():
    readings = [(at(0), 4), (at(1), 5)]
    periods = compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4)
    assert len(periods) == 1
    assert periods[0].is_open_at_range_end is True


def test_closed_period_not_flagged_as_open():
    readings = [(at(0), 4), (at(1), 2)]
    periods = compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4)
    assert periods[0].is_open_at_range_end is False


def test_display_end_at_uses_next_below_threshold_observation():
    readings = [(at(0), 4), (at(5), 2)]
    periods = compute_elevated_symptom_periods("fatigue", "Fatigue", readings, threshold=4)
    assert periods[0].display_end_at == at(5)


def test_display_end_at_falls_back_to_capped_extension_when_no_next_reading():
    readings = [(at(0), 4)]
    periods = compute_elevated_symptom_periods(
        "fatigue", "Fatigue", readings, threshold=4, gap_tolerance=timedelta(hours=36)
    )
    # min(12h, 36h/2) = min(12h, 18h) = 12h
    assert periods[0].display_end_at == at(0) + timedelta(hours=12)


def test_display_end_at_clamped_to_resolved_request_end():
    readings = [(at(0), 4)]
    range_end = at(3)
    periods = compute_elevated_symptom_periods(
        "fatigue", "Fatigue", readings, threshold=4, gap_tolerance=timedelta(hours=36), range_end=range_end
    )
    assert periods[0].display_end_at == range_end


def test_display_end_at_never_precedes_last_elevated_at():
    readings = [(at(0), 4)]
    range_end = at(0) - timedelta(hours=1)  # pathological: end before the reading itself
    periods = compute_elevated_symptom_periods(
        "fatigue", "Fatigue", readings, threshold=4, range_end=range_end
    )
    assert periods[0].display_end_at == at(0)


def test_readings_out_of_chronological_order_are_sorted_before_grouping():
    # Input given out of order; correct chronological order is
    # at(0)=4, at(1)=5, at(2)=4 — all elevated, no splitting reading,
    # so they must still group into a single period despite the
    # scrambled input order.
    readings = [(at(2), 4), (at(0), 4), (at(1), 5)]
    periods = compute_elevated_symptom_periods(
        "fatigue", "Fatigue", readings, threshold=4, gap_tolerance=timedelta(hours=36)
    )
    assert len(periods) == 1
    assert periods[0].first_elevated_at == at(0)
    assert periods[0].last_elevated_at == at(2)
    assert periods[0].peak_score == 5
    assert periods[0].peak_at == at(1)


@pytest.mark.parametrize("threshold", [0, 6, -1, 100])
def test_invalid_threshold_rejected(threshold):
    with pytest.raises(ValueError):
        compute_elevated_symptom_periods("fatigue", "Fatigue", [(at(0), 4)], threshold=threshold)


@pytest.mark.parametrize("gap_tolerance", [timedelta(0), timedelta(hours=-1)])
def test_invalid_gap_tolerance_rejected(gap_tolerance):
    with pytest.raises(ValueError):
        compute_elevated_symptom_periods(
            "fatigue", "Fatigue", [(at(0), 4)], threshold=4, gap_tolerance=gap_tolerance
        )


def test_default_threshold_and_gap_tolerance_constants():
    assert DEFAULT_THRESHOLD == 4
    assert DEFAULT_GAP_TOLERANCE == timedelta(hours=36)
