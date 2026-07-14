"""Temporary signal-explorer endpoint service (Patient Detail Signals
tab, advanced explorer — Phase 1 backend). Coexists with
patient_signals_service.py / the existing GET .../signals endpoint,
which is untouched and keeps its exact current behavior. This service
is expected to eventually replace that one once the new explorer UI is
built and adopted; until then both share metric metadata and
per-source query helpers from app/services/signal_data.py rather than
duplicating them.
"""

import math
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException

from app.db import get_connection
from app.schemas.patient_signals import SignalPoint, SignalStats
from app.schemas.signal_explorer import (
    ElevatedSymptomPeriodOut,
    SignalExplorerLane,
    SignalExplorerResponse,
    SymptomObservation,
)
from app.services.patient_detail_service import _fetch_anchor, _fetch_patient_identity
from app.services.patient_detail_windows import PATIENT_DETAIL_WINDOW_DURATIONS
from app.services.signal_data import (
    ALL_SIGNAL_KEYS,
    BEHAVIORAL_SIGNAL_KEYS,
    FITBIT_QUERY_CONFIG,
    FITBIT_SIGNAL_KEYS,
    SEVERITY_SYMPTOM_KEYS,
    SIGNAL_META,
    SYMPTOM_QUERY_CONFIG,
    SYMPTOM_SIGNAL_KEYS,
    VITALSTREAM_QUERY_CONFIG,
    VITALSTREAM_SIGNAL_KEYS,
    available_metrics_for_source,
    count_raw_points,
    fetch_bucketed_points,
    fetch_raw_points,
    parse_metric_keys,
)
from app.services.symptom_episodes import (
    MAX_THRESHOLD,
    MIN_THRESHOLD,
    compute_elevated_symptom_periods,
)

# --- Range limits (Part F) ---
MAX_EXPLORER_RANGE = timedelta(days=90)
MAX_RAW_POINTS_PER_SERIES = 5000

# --- Resolution ladder (Part G) ---
# 1m/3h/6h exist only as intermediate rungs "auto" can land on; the
# request's `aggregation` param does not expose them explicitly (it
# keeps the old endpoint's vocabulary plus "auto" — see
# EXPLICIT_AGGREGATIONS below).
RESOLUTION_LADDER: list[tuple[str, timedelta | None]] = [
    ("raw", None),
    ("1m", timedelta(minutes=1)),
    ("5m", timedelta(minutes=5)),
    ("20m", timedelta(minutes=20)),
    ("hourly", timedelta(hours=1)),
    ("3h", timedelta(hours=3)),
    ("6h", timedelta(hours=6)),
    ("daily", timedelta(days=1)),
]
RESOLUTION_BUCKET_INTERVALS: dict[str, timedelta | None] = dict(RESOLUTION_LADDER)
RESOLUTION_NAMES: list[str] = [name for name, _ in RESOLUTION_LADDER]
EXPLICIT_AGGREGATIONS = {"raw", "5m", "20m", "hourly", "daily"}

# Target point count per lane for "auto" resolution selection — chosen
# to sit in the requested ~800-1000 range.
TARGET_POINTS_PER_LANE = 900
# Generous headroom multiplier on the per-lane target when many lanes
# are requested at once, so a single very-wide-range multi-lane
# request doesn't return an unbounded total payload.
MAX_LANE_FANOUT = 8

# Bucket origin (Part G): a stable fixed epoch, not the request's own
# window_end — see fetch_bucketed_points()'s `origin` parameter in
# signal_data.py. Anchor-relative mode uses anchor_ts instead (below).
STABLE_BUCKET_ORIGIN = datetime(2000, 1, 1, tzinfo=timezone.utc)


def _parse_severity_symptom_keys(raw: str | None) -> list[str]:
    """Validates against SEVERITY_SYMPTOM_KEYS specifically (not
    SYMPTOM_SIGNAL_KEYS) so a behavioral key can never reach
    elevated-symptom-period computation — see symptom_episodes.py."""
    if not raw:
        return []
    keys = [k.strip() for k in raw.split(",") if k.strip()]
    behavioral = [k for k in keys if k in BEHAVIORAL_SIGNAL_KEYS]
    if behavioral:
        raise HTTPException(
            status_code=422,
            detail=(
                f"symptom_key(s) {', '.join(behavioral)} are behavioral fields (binary, not a 1-5 severity "
                "scale) and cannot be used for elevated-symptom-period computation."
            ),
        )
    unknown = [k for k in keys if k not in SEVERITY_SYMPTOM_KEYS]
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown symptom_key(s): {', '.join(unknown)}")
    return keys


def _resolve_range(
    anchor_observed_at: datetime | None,
    window: str | None,
    start: datetime | None,
    end: datetime | None,
    anchor_ts: datetime | None,
    pre_hours: float,
    post_hours: float,
) -> tuple[str, datetime | None, datetime | None, datetime | None]:
    """Returns (range_mode, resolved_start, resolved_end, bucket_origin_anchor).
    Exactly one range mode may be specified. resolved_end may be None
    only in window mode, when the patient has no data at all yet
    (mirrors the existing /signals endpoint's behavior of returning
    empty series rather than erroring in that case)."""
    modes_supplied: list[str] = []
    if window is not None:
        modes_supplied.append("window")
    if start is not None or end is not None:
        modes_supplied.append("absolute")
    if anchor_ts is not None:
        modes_supplied.append("anchor_relative")

    if len(modes_supplied) > 1:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Only one range mode may be specified at a time; got {', '.join(modes_supplied)}. "
                "Use exactly one of: window, start+end, anchor_ts."
            ),
        )

    if "absolute" in modes_supplied:
        if start is None or end is None:
            raise HTTPException(status_code=422, detail="Absolute range mode requires both start and end.")
        if start.tzinfo is None or end.tzinfo is None:
            raise HTTPException(status_code=422, detail="start and end must be timezone-aware timestamps.")
        if start >= end:
            raise HTTPException(status_code=422, detail="start must be before end.")
        if end - start > MAX_EXPLORER_RANGE:
            raise HTTPException(
                status_code=422,
                detail=f"Requested range ({end - start}) exceeds the maximum allowed range ({MAX_EXPLORER_RANGE}).",
            )
        return "absolute", start, end, None

    if "anchor_relative" in modes_supplied:
        if anchor_ts.tzinfo is None:
            raise HTTPException(status_code=422, detail="anchor_ts must be a timezone-aware timestamp.")
        if pre_hours <= 0:
            raise HTTPException(status_code=422, detail="pre_hours must be positive.")
        if post_hours < 0:
            raise HTTPException(status_code=422, detail="post_hours must be nonnegative.")
        resolved_start = anchor_ts - timedelta(hours=pre_hours)
        resolved_end = anchor_ts + timedelta(hours=post_hours)
        if resolved_end - resolved_start > MAX_EXPLORER_RANGE:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Requested anchor range ({resolved_end - resolved_start}) exceeds the maximum allowed "
                    f"range ({MAX_EXPLORER_RANGE})."
                ),
            )
        return "anchor_relative", resolved_start, resolved_end, anchor_ts

    # Default / explicit window mode: current patient-relative window
    # logic, unchanged from patient_signals_service.py.
    window_key = window or "24h"
    duration = PATIENT_DETAIL_WINDOW_DURATIONS[window_key]
    resolved_end = anchor_observed_at
    resolved_start = anchor_observed_at - duration if (anchor_observed_at and duration) else None
    return "window", resolved_start, resolved_end, None


def _bucket_count_estimate(duration: timedelta, bucket_width: timedelta) -> int:
    if duration.total_seconds() <= 0:
        return 1
    return max(1, math.ceil(duration / bucket_width))


def _next_safe_resolution_after(current: str, duration: timedelta, lane_count: int) -> str:
    start_idx = RESOLUTION_NAMES.index(current) + 1
    for name in RESOLUTION_NAMES[start_idx:]:
        estimate = _bucket_count_estimate(duration, RESOLUTION_BUCKET_INTERVALS[name])
        if estimate * max(lane_count, 1) <= TARGET_POINTS_PER_LANE * MAX_LANE_FANOUT:
            return name
    return "daily"


def select_resolution(
    requested_aggregation: str,
    duration: timedelta,
    lane_count: int,
    raw_counts_by_lane: dict[str, int],
) -> tuple[str, timedelta | None, list[str]]:
    """Pure resolution-selection logic (Part G), independently
    testable from raw_counts_by_lane supplied by the caller (normally
    from signal_data.count_raw_points). Considers: resolved duration
    (bucket-count estimate per candidate resolution), observed raw
    point density (raw_counts_by_lane), and requested lane count
    (MAX_LANE_FANOUT budget). Never returns 'raw' when any lane's
    observed raw count exceeds MAX_RAW_POINTS_PER_SERIES."""
    warnings: list[str] = []
    max_raw_count = max(raw_counts_by_lane.values(), default=0)

    if requested_aggregation != "auto":
        if requested_aggregation == "raw" and max_raw_count > MAX_RAW_POINTS_PER_SERIES:
            resolution = _next_safe_resolution_after("raw", duration, lane_count)
            warnings.append(
                f"Requested aggregation 'raw' would return {max_raw_count} points for at least one lane "
                f"(limit {MAX_RAW_POINTS_PER_SERIES}); automatically downgraded to '{resolution}'."
            )
            return resolution, RESOLUTION_BUCKET_INTERVALS[resolution], warnings
        return requested_aggregation, RESOLUTION_BUCKET_INTERVALS[requested_aggregation], warnings

    for name, bucket_width in RESOLUTION_LADDER:
        estimate = max_raw_count if name == "raw" else _bucket_count_estimate(duration, bucket_width)
        if name == "raw" and estimate > MAX_RAW_POINTS_PER_SERIES:
            continue
        if estimate <= TARGET_POINTS_PER_LANE and estimate * max(lane_count, 1) <= TARGET_POINTS_PER_LANE * MAX_LANE_FANOUT:
            return name, RESOLUTION_BUCKET_INTERVALS[name], warnings

    warnings.append("Resolved range/lane count is very large; using the coarsest available resolution ('daily').")
    return "daily", RESOLUTION_BUCKET_INTERVALS["daily"], warnings


def _lane_from_raw(metric_key: str, rows: list[tuple[datetime, float]]) -> SignalExplorerLane:
    meta = SIGNAL_META[metric_key]
    values = [v for _observed_at, v in rows]
    points = [SignalPoint(observed_at=observed_at, value=round(v, 3)) for observed_at, v in rows]
    stats = SignalStats(
        latest=values[-1] if values else None,
        min=min(values) if values else None,
        max=max(values) if values else None,
        avg=round(sum(values) / len(values), 3) if values else None,
        count=len(values),
    )
    return SignalExplorerLane(
        metric_key=metric_key, label=meta["label"], unit=meta["unit"] or None, group=meta["group"],
        source=meta["source"], points=points, stats=stats,
    )


def _lane_from_bucketed(metric_key: str, rows: list[tuple[datetime, float, float, float, int]]) -> SignalExplorerLane:
    meta = SIGNAL_META[metric_key]
    points = [
        SignalPoint(observed_at=bucket_start, value=round(avg_v, 3), min=round(min_v, 3), max=round(max_v, 3), count=count)
        for bucket_start, avg_v, min_v, max_v, count in rows
    ]
    avg_values = [p.value for p in points]
    stats = SignalStats(
        latest=avg_values[-1] if avg_values else None,
        min=min((p.min for p in points), default=None),
        max=max((p.max for p in points), default=None),
        avg=round(sum(avg_values) / len(avg_values), 3) if avg_values else None,
        count=sum(p.count or 0 for p in points),
    )
    return SignalExplorerLane(
        metric_key=metric_key, label=meta["label"], unit=meta["unit"] or None, group=meta["group"],
        source=meta["source"], points=points, stats=stats,
    )


def get_signal_explorer(
    patient_device_id: int,
    source: str,
    metrics: str | None,
    window: str | None,
    start: datetime | None,
    end: datetime | None,
    anchor_ts: datetime | None,
    pre_hours: float,
    post_hours: float,
    aggregation: str,
    symptom_keys: str | None,
    symptom_threshold: int,
    symptom_gap_hours: float,
) -> SignalExplorerResponse:
    if not (MIN_THRESHOLD <= symptom_threshold <= MAX_THRESHOLD):
        raise HTTPException(
            status_code=422,
            detail=f"symptom_threshold must be between {MIN_THRESHOLD} and {MAX_THRESHOLD} inclusive.",
        )
    if symptom_gap_hours <= 0:
        raise HTTPException(status_code=422, detail="symptom_gap_hours must be positive.")

    metric_keys = parse_metric_keys(metrics, ALL_SIGNAL_KEYS)
    requested_symptom_keys = _parse_severity_symptom_keys(symptom_keys)

    conn = get_connection()
    try:
        patient_row = _fetch_patient_identity(conn, patient_device_id)
        if patient_row is None:
            raise HTTPException(status_code=404, detail=f"Patient {patient_device_id} not found")

        anchor_observed_at = _fetch_anchor(conn, patient_device_id)

        range_mode, resolved_start, query_window_end, anchor_for_origin = _resolve_range(
            anchor_observed_at, window, start, end, anchor_ts, pre_hours, post_hours
        )
        # resolved_end always has a concrete value in the response even
        # when this patient has no data yet (query_window_end is None
        # only in that edge case, window mode only) — "now" is as
        # reasonable a stand-in as any for an undefined anchor, and the
        # response's lanes/observations are empty either way.
        resolved_end = query_window_end if query_window_end is not None else datetime.now(timezone.utc)

        vitalstream_keys = [k for k in metric_keys if k in VITALSTREAM_SIGNAL_KEYS]
        fitbit_keys = [k for k in metric_keys if k in FITBIT_SIGNAL_KEYS]
        symptom_lane_keys = [k for k in metric_keys if k in SYMPTOM_SIGNAL_KEYS]
        lane_count = len(vitalstream_keys) + len(fitbit_keys) + len(symptom_lane_keys)

        duration = (resolved_end - resolved_start) if resolved_start is not None else MAX_EXPLORER_RANGE

        # Bucket origin (Part G): stable fixed epoch for window/absolute
        # modes; anchor_ts for anchor-relative mode, so bucket
        # boundaries align with T=0.
        bucket_origin = anchor_for_origin if range_mode == "anchor_relative" else STABLE_BUCKET_ORIGIN

        warnings: list[str] = []
        resolution_used = aggregation
        bucket_interval: timedelta | None

        if aggregation not in EXPLICIT_AGGREGATIONS and aggregation != "auto":
            raise HTTPException(
                status_code=422,
                detail=f"Unknown aggregation: {aggregation}. Expected one of "
                       f"{sorted(EXPLICIT_AGGREGATIONS)} or 'auto'.",
            )

        if aggregation == "auto" or aggregation == "raw":
            raw_counts: dict[str, int] = {}
            if query_window_end is not None:
                raw_counts.update(
                    count_raw_points(conn, VITALSTREAM_QUERY_CONFIG, patient_device_id, vitalstream_keys, resolved_start, query_window_end)
                )
                raw_counts.update(
                    count_raw_points(conn, FITBIT_QUERY_CONFIG, patient_device_id, fitbit_keys, resolved_start, query_window_end)
                )
                raw_counts.update(
                    count_raw_points(conn, SYMPTOM_QUERY_CONFIG, patient_device_id, symptom_lane_keys, resolved_start, query_window_end)
                )
            resolution_used, bucket_interval, resolution_warnings = select_resolution(
                aggregation, duration, lane_count, raw_counts
            )
            warnings.extend(resolution_warnings)
        else:
            bucket_interval = RESOLUTION_BUCKET_INTERVALS[aggregation]

        lanes: list[SignalExplorerLane] = []
        if lane_count > 0 and query_window_end is not None:
            if bucket_interval is None:
                vs_points = fetch_raw_points(conn, VITALSTREAM_QUERY_CONFIG, patient_device_id, vitalstream_keys, resolved_start, query_window_end)
                fb_points = fetch_raw_points(conn, FITBIT_QUERY_CONFIG, patient_device_id, fitbit_keys, resolved_start, query_window_end)
                sy_points = fetch_raw_points(conn, SYMPTOM_QUERY_CONFIG, patient_device_id, symptom_lane_keys, resolved_start, query_window_end)
                built = (
                    [_lane_from_raw(k, vs_points.get(k, [])) for k in vitalstream_keys]
                    + [_lane_from_raw(k, fb_points.get(k, [])) for k in fitbit_keys]
                    + [_lane_from_raw(k, sy_points.get(k, [])) for k in symptom_lane_keys]
                )
            else:
                vs_buckets = fetch_bucketed_points(
                    conn, VITALSTREAM_QUERY_CONFIG, patient_device_id, vitalstream_keys, resolved_start, query_window_end,
                    bucket_interval, origin=bucket_origin,
                )
                fb_buckets = fetch_bucketed_points(
                    conn, FITBIT_QUERY_CONFIG, patient_device_id, fitbit_keys, resolved_start, query_window_end,
                    bucket_interval, origin=bucket_origin,
                )
                sy_buckets = fetch_bucketed_points(
                    conn, SYMPTOM_QUERY_CONFIG, patient_device_id, symptom_lane_keys, resolved_start, query_window_end,
                    bucket_interval, origin=bucket_origin,
                )
                built = (
                    [_lane_from_bucketed(k, vs_buckets.get(k, [])) for k in vitalstream_keys]
                    + [_lane_from_bucketed(k, fb_buckets.get(k, [])) for k in fitbit_keys]
                    + [_lane_from_bucketed(k, sy_buckets.get(k, [])) for k in symptom_lane_keys]
                )
            lane_by_key = {lane.metric_key: lane for lane in built}
            lanes = [lane_by_key[key] for key in metric_keys if key in lane_by_key]

        symptom_observations: list[SymptomObservation] = []
        elevated_periods: list[ElevatedSymptomPeriodOut] = []
        gap_tolerance = timedelta(hours=symptom_gap_hours)
        if requested_symptom_keys and query_window_end is not None:
            sy_raw = fetch_raw_points(
                conn, SYMPTOM_QUERY_CONFIG, patient_device_id, requested_symptom_keys, resolved_start, query_window_end
            )
            for key in requested_symptom_keys:
                label = SIGNAL_META[key]["label"]
                rows = sy_raw.get(key, [])
                for observed_at, score in rows:
                    symptom_observations.append(
                        SymptomObservation(
                            symptom_key=key, label=label, observed_at=observed_at, score=score,
                            elevated=score >= symptom_threshold,
                        )
                    )
                for period in compute_elevated_symptom_periods(
                    symptom_key=key, label=label, readings=rows,
                    threshold=symptom_threshold, gap_tolerance=gap_tolerance, range_end=resolved_end,
                ):
                    elevated_periods.append(
                        ElevatedSymptomPeriodOut(
                            symptom_key=period.symptom_key, label=period.label, threshold=period.threshold,
                            first_elevated_at=period.first_elevated_at, last_elevated_at=period.last_elevated_at,
                            display_end_at=period.display_end_at, peak_score=period.peak_score, peak_at=period.peak_at,
                            reading_count=period.reading_count, is_open_at_range_end=period.is_open_at_range_end,
                        )
                    )

        return SignalExplorerResponse(
            patient_device_id=str(patient_device_id),
            source=source,
            range_mode=range_mode,
            resolved_start=resolved_start,
            resolved_end=resolved_end,
            anchor_ts=anchor_ts,
            aggregation_requested=aggregation,
            resolution_used=resolution_used,
            bucket_seconds=int(bucket_interval.total_seconds()) if bucket_interval is not None else None,
            available_metrics=available_metrics_for_source(source),
            lanes=lanes,
            symptom_observations=symptom_observations,
            elevated_symptom_periods=elevated_periods,
            symptom_threshold=symptom_threshold,
            symptom_gap_hours=symptom_gap_hours,
            warnings=warnings,
        )
    finally:
        conn.close()
