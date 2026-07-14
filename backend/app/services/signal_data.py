"""Shared signal metadata and time-series query helpers.

Used by both the existing Patient Detail Signals tab
(patient_signals_service.py) and the temporary signal-explorer
endpoint (signal_explorer_service.py), so there is exactly one metric
vocabulary (SIGNAL_META) and one set of per-source query helpers
instead of two independently-maintained copies. Moved here verbatim
from patient_signals_service.py — behavior is unchanged.

Safety note (source configuration): SourceQueryConfig.table/key_column/
value_column below are informational only (used in docstrings/error
context, never in a query). raw_sql/bucketed_sql are fixed, hardcoded
query text defined once in this file at import time — no table name,
column name, or filter expression here is ever built from request
input. The only request-derived values that reach these queries
(metric_keys, timestamps, bucket_interval, origin) are passed as
psycopg %(name)s parameter placeholders, never string-formatted or
concatenated into the SQL text.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta

from fastapi import HTTPException

from app.schemas.patient_signals import AvailableSignal, SignalPoint, SignalSeries, SignalStats

# label/unit/group/source per selectable signal across all 3 sources.
# VitalStream/Fitbit units without a real spec yet are "" (empty) —
# placeholder metadata, deferred to a dedicated metadata pass, same as
# the original VitalStream advanced-field decision. ms/ts are internal
# VitalStream fields and are deliberately absent (not selectable).
SIGNAL_META: dict[str, dict[str, str]] = {
    # --- VitalStream: Core vitals ---
    "hr": {"label": "Heart Rate", "unit": "bpm", "group": "Core vitals", "source": "vitalstream"},
    "sys": {"label": "Systolic BP", "unit": "mmHg", "group": "Core vitals", "source": "vitalstream"},
    "dia": {"label": "Diastolic BP", "unit": "mmHg", "group": "Core vitals", "source": "vitalstream"},
    "map": {"label": "MAP", "unit": "mmHg", "group": "Core vitals", "source": "vitalstream"},
    "resp": {"label": "Respiratory Rate", "unit": "breaths/min", "group": "Core vitals", "source": "vitalstream"},
    "co": {"label": "CO", "unit": "", "group": "Core vitals", "source": "vitalstream"},
    # --- VitalStream: Advanced hemodynamics ---
    "bv": {"label": "BV", "unit": "", "group": "Advanced hemodynamics", "source": "vitalstream"},
    "ibi": {"label": "Interbeat Interval", "unit": "ms", "group": "Advanced hemodynamics", "source": "vitalstream"},
    "lvet": {"label": "LVET", "unit": "ms", "group": "Advanced hemodynamics", "source": "vitalstream"},
    "sv": {"label": "Stroke Volume", "unit": "", "group": "Advanced hemodynamics", "source": "vitalstream"},
    "ci": {"label": "Cardiac Index", "unit": "", "group": "Advanced hemodynamics", "source": "vitalstream"},
    "svi": {"label": "Stroke Volume Index", "unit": "", "group": "Advanced hemodynamics", "source": "vitalstream"},
    "as": {"label": "AS", "unit": "", "group": "Advanced hemodynamics", "source": "vitalstream"},
    # --- Fitbit ---
    "calories": {"label": "Calories", "unit": "kcal", "group": "Fitbit", "source": "fitbit"},
    "distance": {"label": "Distance", "unit": "mi", "group": "Fitbit", "source": "fitbit"},
    "elevation": {"label": "Elevation", "unit": "ft", "group": "Fitbit", "source": "fitbit"},
    "floors": {"label": "Floors", "unit": "floors", "group": "Fitbit", "source": "fitbit"},
    "heart_rate": {"label": "Heart Rate", "unit": "bpm", "group": "Fitbit", "source": "fitbit"},
    "heart_rate_summary": {"label": "Heart Rate Summary", "unit": "bpm", "group": "Fitbit", "source": "fitbit"},
    "minutesFairlyActive": {"label": "Fairly Active Minutes", "unit": "min", "group": "Fitbit", "source": "fitbit"},
    "minutesLightlyActive": {"label": "Lightly Active Minutes", "unit": "min", "group": "Fitbit", "source": "fitbit"},
    "minutesSedentary": {"label": "Sedentary Minutes", "unit": "min", "group": "Fitbit", "source": "fitbit"},
    "minutesVeryActive": {"label": "Very Active Minutes", "unit": "min", "group": "Fitbit", "source": "fitbit"},
    "sleep": {"label": "Sleep", "unit": "hr", "group": "Fitbit", "source": "fitbit"},
    "sleep_summary": {"label": "Sleep Summary", "unit": "score", "group": "Fitbit", "source": "fitbit"},
    "steps": {"label": "Steps", "unit": "steps", "group": "Fitbit", "source": "fitbit"},
    # --- Symptoms (1-5 severity score; see derived.symptom_severity()
    # in 080_metric_display_helpers.sql / 093_symptom_severity_1_5_scale_thresholds.sql) ---
    "abdominal_pain": {"label": "Abdominal Pain", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "nausea": {"label": "Nausea", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "diarrhea": {"label": "Diarrhea", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "constipation": {"label": "Constipation", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "headache": {"label": "Headache", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "fever": {"label": "Fever", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "tremors": {"label": "Tremors", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "leg_swelling": {"label": "Leg Swelling", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "urinary_symptoms": {"label": "Urinary Symptoms", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "night_time_urination": {"label": "Night Time Urination", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "fatigue": {"label": "Fatigue", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "sleep_disturbances": {"label": "Sleep Disturbances", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "shortness_of_breath": {"label": "Shortness of Breath", "unit": "", "group": "Symptoms", "source": "symptoms"},
    "mood_swings": {"label": "Mood Swings", "unit": "", "group": "Symptoms", "source": "symptoms"},
    # --- Behavioral: same table/source as Symptoms (derived.symptom_facts),
    # a display-grouping distinction only — encoded 0/1, not a 1-5
    # severity score. Must never be processed as an elevated-symptom
    # period (see symptom_episodes.py) — SEVERITY_SYMPTOM_KEYS below
    # (group == "Symptoms") is the set that's safe for that.
    "medication_adherence": {
        "label": "Medication Taken As Prescribed", "unit": "", "group": "Behavioral", "source": "symptoms",
    },
    "smoking": {"label": "Smoking", "unit": "", "group": "Behavioral", "source": "symptoms"},
    "alcohol": {"label": "Alcohol", "unit": "", "group": "Behavioral", "source": "symptoms"},
}

ALL_SIGNAL_KEYS = set(SIGNAL_META.keys())
VITALSTREAM_SIGNAL_KEYS = {k for k, v in SIGNAL_META.items() if v["source"] == "vitalstream"}
FITBIT_SIGNAL_KEYS = {k for k, v in SIGNAL_META.items() if v["source"] == "fitbit"}
SYMPTOM_SIGNAL_KEYS = {k for k, v in SIGNAL_META.items() if v["source"] == "symptoms"}
# Severity-scale symptoms only (group == "Symptoms"), excluding the 3
# binary Behavioral keys. This — not SYMPTOM_SIGNAL_KEYS — is the set
# elevated-symptom-period computation must be scoped to.
SEVERITY_SYMPTOM_KEYS = {k for k, v in SIGNAL_META.items() if v["group"] == "Symptoms"}
BEHAVIORAL_SIGNAL_KEYS = {k for k, v in SIGNAL_META.items() if v["group"] == "Behavioral"}


def parse_metric_keys(raw: str | None, valid_keys: set[str], param_name: str = "metric_key") -> list[str]:
    """Optional by design: absent/blank means zero keys, not an error."""
    if not raw:
        return []
    keys = [k.strip() for k in raw.split(",") if k.strip()]
    unknown = [k for k in keys if k not in valid_keys]
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown {param_name}(s): {', '.join(unknown)}")
    return keys


def signal_keys_for_source(source: str) -> set[str]:
    if source == "vitalstream":
        return VITALSTREAM_SIGNAL_KEYS
    if source == "fitbit":
        return FITBIT_SIGNAL_KEYS
    if source == "symptoms":
        return SYMPTOM_SIGNAL_KEYS
    return ALL_SIGNAL_KEYS


def available_metrics_for_source(source: str) -> list[AvailableSignal]:
    # Always the full set for the requested source, regardless of
    # what's selected — the selector panel needs this to render before
    # anything is picked.
    keys = signal_keys_for_source(source)
    return [
        AvailableSignal(
            metric_key=key, label=meta["label"], unit=meta["unit"] or None,
            group=meta["group"], source=meta["source"],
        )
        for key, meta in SIGNAL_META.items()
        if key in keys
    ]


@dataclass(frozen=True)
class SourceQueryConfig:
    """table/key_column/value_column are documentation only — never
    interpolated into SQL. raw_sql/bucketed_sql are the actual,
    hardcoded query text."""

    source_name: str
    table: str
    key_column: str
    value_column: str
    raw_sql: str
    bucketed_sql: str
    count_sql: str


VITALSTREAM_QUERY_CONFIG = SourceQueryConfig(
    source_name="vitalstream",
    table="derived.vitalstream_signal_facts",
    key_column="raw_metric_key",
    value_column="value",
    count_sql="""
        SELECT raw_metric_key, COUNT(*) AS point_count
        FROM derived.vitalstream_signal_facts
        WHERE patient_device_id = %(patient_device_id)s
          AND raw_metric_key = ANY(%(metric_keys)s)
          AND observed_at <= %(window_end)s
          AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
        GROUP BY raw_metric_key
    """,
    raw_sql="""
        SELECT raw_metric_key, observed_at, value
        FROM derived.vitalstream_signal_facts
        WHERE patient_device_id = %(patient_device_id)s
          AND raw_metric_key = ANY(%(metric_keys)s)
          AND observed_at <= %(window_end)s
          AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
        ORDER BY raw_metric_key, observed_at
    """,
    bucketed_sql="""
        SELECT
            raw_metric_key,
            date_bin(%(bucket_interval)s, observed_at, %(origin)s) AS bucket_start,
            AVG(value) AS avg_value,
            MIN(value) AS min_value,
            MAX(value) AS max_value,
            COUNT(*) AS point_count
        FROM derived.vitalstream_signal_facts
        WHERE patient_device_id = %(patient_device_id)s
          AND raw_metric_key = ANY(%(metric_keys)s)
          AND observed_at <= %(window_end)s
          AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
        GROUP BY raw_metric_key, bucket_start
        ORDER BY raw_metric_key, bucket_start
    """,
)

FITBIT_QUERY_CONFIG = SourceQueryConfig(
    source_name="fitbit",
    table="derived.measurement_facts",
    key_column="metric_key",
    value_column="metric_value",
    count_sql="""
        SELECT metric_key, COUNT(*) AS point_count
        FROM derived.measurement_facts
        WHERE patient_device_id = %(patient_device_id)s
          AND source = 'fitbit'
          AND metric_key = ANY(%(metric_keys)s)
          AND observed_at <= %(window_end)s
          AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
        GROUP BY metric_key
    """,
    raw_sql="""
        SELECT metric_key, observed_at, metric_value
        FROM derived.measurement_facts
        WHERE patient_device_id = %(patient_device_id)s
          AND source = 'fitbit'
          AND metric_key = ANY(%(metric_keys)s)
          AND observed_at <= %(window_end)s
          AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
        ORDER BY metric_key, observed_at
    """,
    bucketed_sql="""
        SELECT
            metric_key,
            date_bin(%(bucket_interval)s, observed_at, %(origin)s) AS bucket_start,
            AVG(metric_value) AS avg_value,
            MIN(metric_value) AS min_value,
            MAX(metric_value) AS max_value,
            COUNT(*) AS point_count
        FROM derived.measurement_facts
        WHERE patient_device_id = %(patient_device_id)s
          AND source = 'fitbit'
          AND metric_key = ANY(%(metric_keys)s)
          AND observed_at <= %(window_end)s
          AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
        GROUP BY metric_key, bucket_start
        ORDER BY metric_key, bucket_start
    """,
)

SYMPTOM_QUERY_CONFIG = SourceQueryConfig(
    source_name="symptoms",
    table="derived.symptom_facts",
    key_column="symptom_key",
    value_column="symptom_score",
    count_sql="""
        SELECT symptom_key, COUNT(*) AS point_count
        FROM derived.symptom_facts
        WHERE patient_device_id = %(patient_device_id)s
          AND symptom_key = ANY(%(metric_keys)s)
          AND observed_at <= %(window_end)s
          AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
        GROUP BY symptom_key
    """,
    raw_sql="""
        SELECT symptom_key, observed_at, symptom_score
        FROM derived.symptom_facts
        WHERE patient_device_id = %(patient_device_id)s
          AND symptom_key = ANY(%(metric_keys)s)
          AND observed_at <= %(window_end)s
          AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
        ORDER BY symptom_key, observed_at
    """,
    bucketed_sql="""
        SELECT
            symptom_key,
            date_bin(%(bucket_interval)s, observed_at, %(origin)s) AS bucket_start,
            AVG(symptom_score) AS avg_value,
            MIN(symptom_score) AS min_value,
            MAX(symptom_score) AS max_value,
            COUNT(*) AS point_count
        FROM derived.symptom_facts
        WHERE patient_device_id = %(patient_device_id)s
          AND symptom_key = ANY(%(metric_keys)s)
          AND observed_at <= %(window_end)s
          AND (%(window_start)s::timestamptz IS NULL OR observed_at >= %(window_start)s)
        GROUP BY symptom_key, bucket_start
        ORDER BY symptom_key, bucket_start
    """,
)

def fetch_raw_points(
    conn, config: SourceQueryConfig, patient_device_id: int, metric_keys: list[str], window_start, window_end
) -> dict[str, list[tuple[datetime, float]]]:
    if not metric_keys or window_end is None:
        return {}
    with conn.cursor() as cur:
        cur.execute(
            config.raw_sql,
            {
                "patient_device_id": patient_device_id,
                "metric_keys": metric_keys,
                "window_end": window_end,
                "window_start": window_start,
            },
        )
        rows = cur.fetchall()

    points: dict[str, list[tuple[datetime, float]]] = {key: [] for key in metric_keys}
    for key, observed_at, value in rows:
        points.setdefault(key, []).append((observed_at, float(value)))
    return points


def count_raw_points(
    conn, config: SourceQueryConfig, patient_device_id: int, metric_keys: list[str], window_start, window_end
) -> dict[str, int]:
    """Cheap COUNT(*)-per-key lookup, used by the signal-explorer's
    'auto' resolution selection (app/services/signal_explorer_service.py)
    to decide bucket width from an observed point count rather than a
    guess. Not used by the existing /signals endpoint."""
    if not metric_keys or window_end is None:
        return {key: 0 for key in metric_keys}
    with conn.cursor() as cur:
        cur.execute(
            config.count_sql,
            {
                "patient_device_id": patient_device_id,
                "metric_keys": metric_keys,
                "window_end": window_end,
                "window_start": window_start,
            },
        )
        rows = cur.fetchall()

    counts: dict[str, int] = {key: 0 for key in metric_keys}
    for key, count in rows:
        counts[key] = count
    return counts


def fetch_bucketed_points(
    conn,
    config: SourceQueryConfig,
    patient_device_id: int,
    metric_keys: list[str],
    window_start,
    window_end,
    bucket_interval: timedelta,
    origin: datetime | None = None,
) -> dict[str, list[tuple[datetime, float, float, float, int]]]:
    """origin: bucket-alignment anchor for date_bin(). Defaults to
    window_end when omitted — this is the existing Signals tab's
    behavior (buckets anchored to the patient-relative window's own
    end), unchanged. The signal-explorer service passes an explicit
    origin (a stable fixed epoch, or anchor_ts in anchor-relative
    mode) instead — see signal_explorer_service.py."""
    if not metric_keys or window_end is None:
        return {}
    with conn.cursor() as cur:
        cur.execute(
            config.bucketed_sql,
            {
                "patient_device_id": patient_device_id,
                "metric_keys": metric_keys,
                "window_end": window_end,
                "window_start": window_start,
                "bucket_interval": bucket_interval,
                "origin": origin if origin is not None else window_end,
            },
        )
        rows = cur.fetchall()

    buckets: dict[str, list[tuple[datetime, float, float, float, int]]] = {key: [] for key in metric_keys}
    for key, bucket_start, avg_value, min_value, max_value, point_count in rows:
        buckets.setdefault(key, []).append(
            (bucket_start, float(avg_value), float(min_value), float(max_value), point_count)
        )
    return buckets


def raw_series(metric_key: str, rows: list[tuple[datetime, float]]) -> SignalSeries:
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
    return SignalSeries(
        metric_key=metric_key, label=meta["label"], unit=meta["unit"] or None, group=meta["group"],
        points=points, stats=stats,
    )


def bucketed_series(metric_key: str, rows: list[tuple[datetime, float, float, float, int]]) -> SignalSeries:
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
    return SignalSeries(
        metric_key=metric_key, label=meta["label"], unit=meta["unit"] or None, group=meta["group"],
        points=points, stats=stats,
    )
