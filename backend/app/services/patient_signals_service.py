from fastapi import HTTPException

from app.db import get_connection
from app.schemas.patient_signals import PatientSignalsResponse, SignalSeries
from app.services.patient_detail_service import _fetch_anchor, _fetch_patient_identity
from app.services.patient_detail_windows import PATIENT_DETAIL_WINDOW_DURATIONS
from app.services.signal_aggregation import SIGNAL_AGGREGATION_BUCKET_INTERVALS
from app.services.signal_data import (
    ALL_SIGNAL_KEYS,
    FITBIT_QUERY_CONFIG,
    FITBIT_SIGNAL_KEYS,
    SYMPTOM_QUERY_CONFIG,
    SYMPTOM_SIGNAL_KEYS,
    VITALSTREAM_QUERY_CONFIG,
    VITALSTREAM_SIGNAL_KEYS,
    available_metrics_for_source,
    bucketed_series,
    fetch_bucketed_points,
    fetch_raw_points,
    parse_metric_keys,
    raw_series,
)


def get_patient_signals(
    patient_device_id: int, source: str, window: str, aggregation: str, metrics: str | None
) -> PatientSignalsResponse:
    """Read-only telemetry exploration view across 3 sources —
    VitalStream (derived.vitalstream_signal_facts), Fitbit
    (derived.measurement_facts WHERE source='fitbit'), and Symptoms +
    Behavioral (derived.symptom_facts, distinguished only by
    SIGNAL_META's `group`, not by schema). Never queries raw.* (still
    unpopulated). Same 404 pattern and patient-relative anchor concept
    as patient_detail_service.py (imported directly to avoid
    duplicating it).

    Metric metadata and per-source query helpers live in
    app/services/signal_data.py, shared with the signal-explorer
    endpoint (app/services/signal_explorer_service.py) — this function
    itself is unchanged behavior from before that extraction."""
    metric_keys = parse_metric_keys(metrics, ALL_SIGNAL_KEYS)

    conn = get_connection()
    try:
        patient_row = _fetch_patient_identity(conn, patient_device_id)
        if patient_row is None:
            raise HTTPException(status_code=404, detail=f"Patient {patient_device_id} not found")

        anchor_observed_at = _fetch_anchor(conn, patient_device_id)
        duration = PATIENT_DETAIL_WINDOW_DURATIONS[window]
        window_start = anchor_observed_at - duration if (anchor_observed_at and duration) else None
        window_end = anchor_observed_at

        series_by_key: dict[str, SignalSeries] = {}
        if metric_keys:
            vitalstream_keys = [k for k in metric_keys if k in VITALSTREAM_SIGNAL_KEYS]
            fitbit_keys = [k for k in metric_keys if k in FITBIT_SIGNAL_KEYS]
            symptom_keys = [k for k in metric_keys if k in SYMPTOM_SIGNAL_KEYS]

            bucket_interval = SIGNAL_AGGREGATION_BUCKET_INTERVALS[aggregation]
            if bucket_interval is None:
                vs_points = fetch_raw_points(conn, VITALSTREAM_QUERY_CONFIG, patient_device_id, vitalstream_keys, window_start, window_end)
                fb_points = fetch_raw_points(conn, FITBIT_QUERY_CONFIG, patient_device_id, fitbit_keys, window_start, window_end)
                sy_points = fetch_raw_points(conn, SYMPTOM_QUERY_CONFIG, patient_device_id, symptom_keys, window_start, window_end)
                for key in vitalstream_keys:
                    series_by_key[key] = raw_series(key, vs_points.get(key, []))
                for key in fitbit_keys:
                    series_by_key[key] = raw_series(key, fb_points.get(key, []))
                for key in symptom_keys:
                    series_by_key[key] = raw_series(key, sy_points.get(key, []))
            else:
                vs_buckets = fetch_bucketed_points(
                    conn, VITALSTREAM_QUERY_CONFIG, patient_device_id, vitalstream_keys, window_start, window_end, bucket_interval
                )
                fb_buckets = fetch_bucketed_points(
                    conn, FITBIT_QUERY_CONFIG, patient_device_id, fitbit_keys, window_start, window_end, bucket_interval
                )
                sy_buckets = fetch_bucketed_points(
                    conn, SYMPTOM_QUERY_CONFIG, patient_device_id, symptom_keys, window_start, window_end, bucket_interval
                )
                for key in vitalstream_keys:
                    series_by_key[key] = bucketed_series(key, vs_buckets.get(key, []))
                for key in fitbit_keys:
                    series_by_key[key] = bucketed_series(key, fb_buckets.get(key, []))
                for key in symptom_keys:
                    series_by_key[key] = bucketed_series(key, sy_buckets.get(key, []))

        # Reassemble in the original requested order.
        series = [series_by_key[key] for key in metric_keys if key in series_by_key]

        return PatientSignalsResponse(
            patient_device_id=str(patient_device_id),
            source=source,
            window=window,
            aggregation=aggregation,
            available_metrics=available_metrics_for_source(source),
            series=series,
            risk_timeline=[],
        )
    finally:
        conn.close()
