from datetime import datetime

from fastapi import HTTPException

from app.db import get_connection
from app.schemas.patient_detail import (
    AvailableMetric,
    CurrentRisk,
    MetricPoint,
    MetricStats,
    PatientDetailFilters,
    PatientDetailPatient,
    PatientDetailResponse,
    PatientDetailWindow,
    PatientMetric,
    RiskTimelineHover,
    RiskTimelineHoverMetricValue,
    RiskTimelinePoint,
    RoleAction,
    SymptomSummaryItem,
)
from app.services.hover_service import METRIC_META
from app.services.landing_service import FITBIT_METRIC_KEYS, VITALSTREAM_METRIC_KEYS
from app.services.patient_detail_windows import (
    PATIENT_DETAIL_BUCKET_INTERVALS,
    PATIENT_DETAIL_WINDOW_DURATIONS,
    PATIENT_DETAIL_WINDOW_LABELS,
)
from app.services.risk_levels import risk_level_from_score

ALL_METRIC_KEYS = VITALSTREAM_METRIC_KEYS | FITBIT_METRIC_KEYS

TREND_LABELS = {"up": "Increasing", "down": "Decreasing", "stable": "Stable"}

# Not implemented yet, for either role — every entry is enabled=False
# with a reason so the frontend can render a clean disabled/coming-soon
# state instead of a broken button. See plan decision "role_actions".
ROLE_ACTIONS: dict[str, list[RoleAction]] = {
    "clinician": [
        RoleAction(key="comment", label="Add Comment", enabled=False, reason="Not implemented yet"),
        RoleAction(key="acknowledge", label="Acknowledge", enabled=False, reason="Not implemented yet"),
    ],
    "research_ops": [
        RoleAction(
            key="signal_explorer", label="Signal Explorer", enabled=False, reason="Not implemented yet"
        ),
        RoleAction(key="data_status", label="Data Status", enabled=False, reason="Not implemented yet"),
    ],
}

BASELINE_LABEL = "Start of selected window"


def _metric_keys_for_source(source: str) -> set[str]:
    if source == "vitalstream":
        return set(VITALSTREAM_METRIC_KEYS)
    if source == "fitbit":
        return set(FITBIT_METRIC_KEYS)
    if source == "symptoms":
        return set()
    return set(ALL_METRIC_KEYS)


def _metric_source(metric_key: str) -> str:
    return "vitalstream" if metric_key in VITALSTREAM_METRIC_KEYS else "fitbit"


def _parse_compare(compare: str | None) -> list[str]:
    if not compare:
        return []
    keys = [k.strip() for k in compare.split(",") if k.strip()]
    unknown = [k for k in keys if k not in ALL_METRIC_KEYS]
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown metric_key(s) in compare: {', '.join(unknown)}")
    return keys


def _contribution_score(metric_key: str, value: float | None) -> float | None:
    """Heuristic display proxy — normalized deviation from the metric's
    normal range midpoint, matching the prototype's computeContrib().
    Not a real clinical attribution model."""
    if value is None:
        return None
    meta = METRIC_META.get(metric_key)
    normal_min = meta.get("normal_min") if meta else None
    normal_max = meta.get("normal_max") if meta else None
    if normal_min is None or normal_max is None:
        return 30.0
    mid = (normal_min + normal_max) / 2
    half_range = (normal_max - normal_min) / 2 or 1
    deviation = abs(value - mid) / half_range
    return round(min(100.0, deviation * 60 + 10), 1)


def _fetch_patient_identity(conn, patient_device_id: int):
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT patient_device_id, patient_label, device_external_id, status
            FROM app.patient_devices
            WHERE patient_device_id = %s
            """,
            (patient_device_id,),
        )
        return cur.fetchone()


def _fetch_current_snapshot(conn, patient_device_id: int):
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT metric_latest, symptom_score, risk_score, risk_trend, refreshed_at
            FROM derived.v_landing_with_ack
            WHERE patient_device_id = %s AND window_key = 'latest_24h_patient_relative'
            """,
            (patient_device_id,),
        )
        return cur.fetchone()


def _fetch_anchor(conn, patient_device_id: int) -> datetime | None:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT anchor_observed_at FROM derived.v_patient_anchor_times WHERE patient_device_id = %s",
            (patient_device_id,),
        )
        row = cur.fetchone()
        return row[0] if row else None


def _fetch_measurement_buckets(
    conn, patient_device_id: int, metric_keys: list[str], window_start, window_end, bucket_interval
) -> dict[str, list[tuple[datetime, float, str | None]]]:
    if not metric_keys or window_end is None:
        return {}
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT
                metric_key,
                date_bin(%(bucket_interval)s, observed_at, %(origin)s) AS bucket_start,
                AVG(metric_value) AS avg_value,
                derived.metric_severity(metric_key, AVG(metric_value)) AS severity
            FROM derived.measurement_facts
            WHERE patient_device_id = %(patient_device_id)s
              AND metric_key = ANY(%(metric_keys)s)
              AND observed_at <= %(window_end)s
              AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
            GROUP BY metric_key, bucket_start
            ORDER BY metric_key, bucket_start
            """,
            {
                "patient_device_id": patient_device_id,
                "metric_keys": metric_keys,
                "window_end": window_end,
                "window_start": window_start,
                "bucket_interval": bucket_interval,
                "origin": window_end,
            },
        )
        rows = cur.fetchall()

    # (bucket_start, avg_value, severity-at-that-bucket) — severity is
    # computed per bucket, not copied from "current" status, so the
    # hover tooltip on older graph points reflects what things looked
    # like at that point in time, not today's severity.
    buckets: dict[str, list[tuple[datetime, float, str | None]]] = {key: [] for key in metric_keys}
    for metric_key, bucket_start, avg_value, severity in rows:
        buckets.setdefault(metric_key, []).append((bucket_start, float(avg_value), severity))
    return buckets


def _fetch_measurement_stats(
    conn, patient_device_id: int, metric_keys: list[str], window_start, window_end
) -> dict[str, dict]:
    if not metric_keys or window_end is None:
        return {}
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT
                metric_key,
                MIN(metric_value) AS min_value,
                MAX(metric_value) AS max_value,
                AVG(metric_value) AS avg_value,
                (ARRAY_AGG(metric_value ORDER BY observed_at ASC))[1] AS first_value,
                (ARRAY_AGG(metric_value ORDER BY observed_at DESC))[1] AS last_value
            FROM derived.measurement_facts
            WHERE patient_device_id = %(patient_device_id)s
              AND metric_key = ANY(%(metric_keys)s)
              AND observed_at <= %(window_end)s
              AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
            GROUP BY metric_key
            """,
            {
                "patient_device_id": patient_device_id,
                "metric_keys": metric_keys,
                "window_end": window_end,
                "window_start": window_start,
            },
        )
        rows = cur.fetchall()

    stats: dict[str, dict] = {}
    for metric_key, min_value, max_value, avg_value, first_value, last_value in rows:
        stats[metric_key] = {
            "min": float(min_value),
            "max": float(max_value),
            "avg": float(avg_value),
            "first_value": float(first_value),
            "last_value": float(last_value),
        }
    return stats


def _fetch_risk_buckets(
    conn, patient_device_id: int, window_start, window_end, bucket_interval
) -> list[tuple[datetime, float]]:
    if window_end is None:
        return []
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT
                date_bin(%(bucket_interval)s, observed_at, %(origin)s) AS bucket_start,
                AVG(risk_score) AS avg_score
            FROM derived.risk_score_facts
            WHERE patient_device_id = %(patient_device_id)s
              AND observed_at <= %(window_end)s
              AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
            GROUP BY bucket_start
            ORDER BY bucket_start
            """,
            {
                "patient_device_id": patient_device_id,
                "window_end": window_end,
                "window_start": window_start,
                "bucket_interval": bucket_interval,
                "origin": window_end,
            },
        )
        return [(bucket_start, float(avg_score)) for bucket_start, avg_score in cur.fetchall()]


def _fetch_symptom_readings(conn, patient_device_id: int, window_start, window_end):
    if window_end is None:
        return []
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT symptom_key, symptom_score, observed_at,
                   derived.symptom_severity(symptom_score) AS severity
            FROM derived.symptom_facts
            WHERE patient_device_id = %(patient_device_id)s
              AND observed_at <= %(window_end)s
              AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
            ORDER BY symptom_key, observed_at
            """,
            {
                "patient_device_id": patient_device_id,
                "window_end": window_end,
                "window_start": window_start,
            },
        )
        return cur.fetchall()


_SYMPTOM_LABELS = {"severe": "Severe", "moderate": "Present", "mild": "Low", "none": "None"}


def get_patient_detail(
    patient_device_id: int, window: str, role: str, source: str, compare: str | None
) -> PatientDetailResponse:
    """Read-only patient detail view. 'Current' status is always the
    precomputed 24h landing snapshot (independent of the graph window
    below); the graph series are computed live, scoped to `window`.
    Never queries raw.* — only app.patient_devices, the derived views,
    and the derived.*_facts tables directly (no new physical table)."""
    compare_metric_keys = _parse_compare(compare)

    conn = get_connection()
    try:
        patient_row = _fetch_patient_identity(conn, patient_device_id)
        if patient_row is None:
            raise HTTPException(status_code=404, detail=f"Patient {patient_device_id} not found")
        _, patient_label, device_external_id, _status = patient_row

        anchor_observed_at = _fetch_anchor(conn, patient_device_id)
        duration = PATIENT_DETAIL_WINDOW_DURATIONS[window]
        window_start = anchor_observed_at - duration if (anchor_observed_at and duration) else None
        window_end = anchor_observed_at

        snapshot_row = _fetch_current_snapshot(conn, patient_device_id)
        if snapshot_row is not None:
            metric_latest, _symptom_score, risk_score, risk_trend, refreshed_at = snapshot_row
            metric_latest = metric_latest or {}
        else:
            metric_latest, risk_score, risk_trend, refreshed_at = {}, None, None, None

        risk_score_f = float(risk_score) if risk_score is not None else None
        risk_level = risk_level_from_score(risk_score_f)

        metric_keys = sorted(_metric_keys_for_source(source))

        stats_by_key = _fetch_measurement_stats(conn, patient_device_id, metric_keys, window_start, window_end)
        buckets_by_key = _fetch_measurement_buckets(
            conn, patient_device_id, metric_keys, window_start, window_end, PATIENT_DETAIL_BUCKET_INTERVALS[window]
        )

        metrics: list[PatientMetric] = []
        for metric_key in metric_keys:
            meta = METRIC_META.get(metric_key, {})
            current = metric_latest.get(metric_key) or {}
            current_value = current.get("value")
            severity = current.get("severity")
            contribution = _contribution_score(metric_key, current_value)

            raw_stats = stats_by_key.get(metric_key)
            stats = None
            if raw_stats is not None:
                vs_reference = (
                    current_value - raw_stats["first_value"] if current_value is not None else None
                )
                stats = MetricStats(
                    min=raw_stats["min"], max=raw_stats["max"], avg=round(raw_stats["avg"], 2),
                    vs_reference=round(vs_reference, 2) if vs_reference is not None else None,
                )

            points = [
                MetricPoint(observed_at=bucket_start, value=round(value, 2))
                for bucket_start, value, _severity in buckets_by_key.get(metric_key, [])
            ]

            metrics.append(
                PatientMetric(
                    metric_key=metric_key,
                    label=meta.get("label", metric_key),
                    unit=meta.get("unit"),
                    source=_metric_source(metric_key),
                    current_value=current_value,
                    severity=severity,
                    contribution_score=contribution,
                    stats=stats,
                    points=points,
                )
            )

        # Rank by contribution for current_risk.top_driver/drivers, same
        # signal the ranked metric cards use — one source of truth.
        ranked = sorted(
            (m for m in metrics if m.contribution_score is not None),
            key=lambda m: m.contribution_score,
            reverse=True,
        )
        top_driver = ranked[0].label if ranked else None
        drivers = [m.label for m in ranked[:3]]

        # Risk timeline, bucketed on the same boundaries as the metric
        # buckets (same bucket_interval + origin) so hover can look up
        # each metric's value at the same bucket_start with a dict get.
        risk_buckets = _fetch_risk_buckets(
            conn, patient_device_id, window_start, window_end, PATIENT_DETAIL_BUCKET_INTERVALS[window]
        )
        bucket_data_by_metric: dict[str, dict[datetime, tuple[float, str | None]]] = {
            metric_key: {bucket_start: (value, sev) for bucket_start, value, sev in points}
            for metric_key, points in buckets_by_key.items()
        }

        # Symptom flags per bucket, same boundaries.
        symptom_readings = _fetch_symptom_readings(conn, patient_device_id, window_start, window_end)
        symptom_bucket_interval = PATIENT_DETAIL_BUCKET_INTERVALS[window]

        def _bucket_start_for(ts: datetime) -> datetime:
            # Mirror date_bin(interval, ts, origin) in Python for the
            # already-fetched symptom rows (small dataset, cheap).
            if window_end is None:
                return ts
            delta = window_end - ts
            buckets_back = delta // symptom_bucket_interval
            return window_end - buckets_back * symptom_bucket_interval

        symptom_flags_by_bucket: dict[datetime, set[str]] = {}
        symptom_counts: dict[str, dict[str, int]] = {}
        symptom_latest: dict[str, tuple[datetime, str]] = {}
        for symptom_key, _symptom_score, observed_at, severity in symptom_readings:
            counts = symptom_counts.setdefault(symptom_key, {"severe": 0, "moderate": 0, "mild": 0, "none": 0})
            counts[severity] = counts.get(severity, 0) + 1
            if symptom_key not in symptom_latest or observed_at > symptom_latest[symptom_key][0]:
                symptom_latest[symptom_key] = (observed_at, severity)
            if severity != "none":
                bucket_start = _bucket_start_for(observed_at)
                symptom_flags_by_bucket.setdefault(bucket_start, set()).add(symptom_key)

        risk_timeline: list[RiskTimelinePoint] = []
        for bucket_start, avg_score in risk_buckets:
            bucket_metric_values: dict[str, RiskTimelineHoverMetricValue] = {}
            severities_at_bucket: list[tuple[str, str]] = []
            for metric_key in metric_keys:
                bucket_entry = bucket_data_by_metric.get(metric_key, {}).get(bucket_start)
                if bucket_entry is None:
                    continue
                value, sev = bucket_entry
                meta = METRIC_META.get(metric_key, {})
                bucket_metric_values[metric_key] = RiskTimelineHoverMetricValue(
                    value=round(value, 2), unit=meta.get("unit"), severity=sev
                )
                if sev:
                    severities_at_bucket.append((metric_key, sev))

            top_drivers_at_bucket = [
                METRIC_META.get(key, {}).get("label", key)
                for key, _sev in sorted(
                    severities_at_bucket,
                    key=lambda pair: {"critical": 0, "high": 1, "mild": 2, "stable": 3}.get(pair[1], 4),
                )[:2]
            ]

            risk_timeline.append(
                RiskTimelinePoint(
                    observed_at=bucket_start,
                    score=round(avg_score, 3),
                    hover=RiskTimelineHover(
                        label=risk_level_from_score(avg_score),
                        top_drivers=top_drivers_at_bucket,
                        symptom_flags=sorted(symptom_flags_by_bucket.get(bucket_start, set())),
                        metric_values=bucket_metric_values,
                    ),
                )
            )

        symptoms: list[SymptomSummaryItem] = []
        for symptom_key, counts in symptom_counts.items():
            latest_severity = symptom_latest[symptom_key][1]
            symptoms.append(
                SymptomSummaryItem(
                    name=symptom_key.replace("_", " ").title(),
                    category=None,
                    current_label=_SYMPTOM_LABELS.get(latest_severity, "None"),
                    severe_count=counts.get("severe", 0),
                    present_count=counts.get("moderate", 0),
                    low_none_count=counts.get("mild", 0) + counts.get("none", 0),
                )
            )
        symptoms.sort(key=lambda s: s.severe_count, reverse=True)

        available_metrics = (
            []
            if source == "symptoms"
            else [
                AvailableMetric(
                    metric_key=key,
                    label=METRIC_META.get(key, {}).get("label", key),
                    source=_metric_source(key),
                    unit=METRIC_META.get(key, {}).get("unit"),
                )
                for key in sorted(ALL_METRIC_KEYS)
            ]
        )

        return PatientDetailResponse(
            patient=PatientDetailPatient(
                patient_device_id=str(patient_device_id),
                display_name=patient_label,
                patient_code=device_external_id,
                location_label=None,  # not in app.patient_devices yet
            ),
            window=PatientDetailWindow(
                key=window,
                start_at=window_start,
                end_at=window_end,
                anchor_at=anchor_observed_at,
                label=PATIENT_DETAIL_WINDOW_LABELS[window],
            ),
            filters=PatientDetailFilters(
                source=source,
                available_sources=["all", "vitalstream", "fitbit", "symptoms"],
                available_metrics=available_metrics,
                compare_metric_keys=compare_metric_keys,
            ),
            current_risk=CurrentRisk(
                score=risk_score_f,
                level=risk_level,
                trend_label=TREND_LABELS.get(risk_trend) if risk_trend else None,
                top_driver=top_driver,
                drivers=drivers,
                updated_at=refreshed_at,
                baseline_label=BASELINE_LABEL,
            ),
            risk_timeline=risk_timeline,
            metrics=metrics,
            symptoms=symptoms,
            behavioral_summary=None,  # no real data source yet — see plan decision #4
            role_actions=ROLE_ACTIONS.get(role, []),
        )
    finally:
        conn.close()
