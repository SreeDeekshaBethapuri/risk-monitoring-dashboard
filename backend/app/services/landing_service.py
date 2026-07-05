from datetime import datetime, timezone

from app.db import get_connection
from app.schemas.dashboard import (
    ActionFlags,
    LandingFilters,
    LandingResponse,
    PatientLandingRow,
)
from app.services.dashboard_windows import WINDOW_DURATIONS, WINDOW_KEY_MAP

# risk_score is stored as a 0-1 fraction. These cut points reproduce the
# prototype's 5-tier risk vocabulary (critical/high/mild/low/stable),
# whose sample data used a 0-100 display scale — thresholds below are
# that same shape scaled to 0-1. Adjust here once a real risk model
# defines its own bucketing.
RISK_LEVEL_THRESHOLDS: list[tuple[str, float]] = [
    ("critical", 0.85),
    ("high", 0.60),
    ("mild", 0.30),
    ("low", 0.15),
]
RISK_LEVEL_ORDER: dict[str, int] = {"critical": 0, "high": 1, "mild": 2, "low": 3, "stable": 4}

VITALSTREAM_METRIC_KEYS = {"hr", "sys_bp", "dia_bp", "map", "rr", "co"}
FITBIT_METRIC_KEYS = {"steps", "sleep_hours"}

ROLE_ACTIONS: dict[str, ActionFlags] = {
    "clinician": ActionFlags(
        can_view_details=True,
        can_comment=True,
        can_acknowledge=True,
        can_open_signal_explorer=False,
        can_view_data_status=False,
    ),
    "research_ops": ActionFlags(
        can_view_details=True,
        can_comment=False,
        can_acknowledge=False,
        can_open_signal_explorer=True,
        can_view_data_status=True,
    ),
}


def _risk_level_from_score(risk_score: float | None) -> str | None:
    if risk_score is None:
        return None
    for level, threshold in RISK_LEVEL_THRESHOLDS:
        if risk_score >= threshold:
            return level
    return "stable"


def _source_status(metric_latest: dict, symptom_score: float | None) -> dict[str, str]:
    metric_keys = set(metric_latest.keys())
    return {
        "vitalstream": "ok" if metric_keys & VITALSTREAM_METRIC_KEYS else "missing",
        "fitbit": "ok" if metric_keys & FITBIT_METRIC_KEYS else "missing",
        "symptoms": "ok" if symptom_score is not None else "missing",
    }


def _data_freshness(anchor_observed_at: datetime | None, refreshed_at: datetime, now: datetime) -> dict:
    return {
        "anchor_age_seconds": (now - anchor_observed_at).total_seconds() if anchor_observed_at else None,
        "refreshed_age_seconds": (now - refreshed_at).total_seconds() if refreshed_at else None,
    }


def _sort_patients(patients: list[PatientLandingRow], sort: str) -> list[PatientLandingRow]:
    if sort == "name":
        return sorted(patients, key=lambda p: p.patient_label.lower())
    if sort == "id":
        return sorted(patients, key=lambda p: int(p.patient_device_id))
    if sort == "updated":
        return sorted(patients, key=lambda p: p.refreshed_at, reverse=True)
    return sorted(
        patients,
        key=lambda p: (RISK_LEVEL_ORDER.get(p.risk_level, len(RISK_LEVEL_ORDER)), -(p.risk_score or 0)),
    )


def get_landing_data(
    window: str, risk: str, sort: str, search: str | None, source: str, role: str
) -> LandingResponse:
    """Read the landing page from the precomputed snapshot/view layer only.

    Never queries raw.* or *_facts tables live. If derived.v_landing_with_ack
    has no rows for the requested window, tells the caller to run the
    refresh script rather than falling back to mock data.
    """
    window_key = WINDOW_KEY_MAP[window]
    now = datetime.now(timezone.utc)
    filters = LandingFilters(window=window, risk=risk, sort=sort, search=search, source=source, role=role)
    window_meta = {"window_key": window_key, "relative_to": "patient_anchor"}

    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT patient_device_id, patient_label, window_key, metric_latest,
                       symptom_score, symptom_summary, symptom_items,
                       risk_score, risk_trend, anchor_observed_at, refreshed_at,
                       ack_status, acknowledged_by, acknowledged_at, ack_comment
                FROM derived.v_landing_with_ack
                WHERE window_key = %s
                ORDER BY patient_device_id
                """,
                (window_key,),
            )
            rows = cur.fetchall()
    finally:
        conn.close()

    if not rows:
        return LandingResponse(
            status="ok",
            message=(
                "No landing snapshot rows found for this window. Run "
                "backend/app/sql/refresh/refresh_dashboard_landing_snapshot.sql."
            ),
            role=role,
            generated_at=now,
            filters=filters,
            window=window_meta,
            patients=[],
        )

    window_duration = WINDOW_DURATIONS[window]
    actions = ROLE_ACTIONS[role]
    patients: list[PatientLandingRow] = []

    for (
        patient_device_id,
        patient_label,
        row_window_key,
        metric_latest,
        symptom_score,
        symptom_summary,
        symptom_items,
        risk_score,
        risk_trend,
        anchor_observed_at,
        refreshed_at,
        ack_status,
        acknowledged_by,
        acknowledged_at,
        ack_comment,
    ) in rows:
        risk_score_f = float(risk_score) if risk_score is not None else None
        risk_level = _risk_level_from_score(risk_score_f)

        if risk != "all" and risk_level != risk:
            continue
        if search and search.lower() not in patient_label.lower():
            continue

        metric_latest = metric_latest or {}
        source_status = _source_status(metric_latest, symptom_score)
        if source != "all" and source_status.get(source) != "ok":
            continue

        window_start = (
            anchor_observed_at - window_duration if (anchor_observed_at and window_duration) else None
        )

        patients.append(
            PatientLandingRow(
                patient_device_id=str(patient_device_id),
                patient_label=patient_label,
                ward=None,  # not present in app.patient_devices yet
                window_key=row_window_key,
                snapshot_window_start=window_start,
                snapshot_window_end=anchor_observed_at,
                anchor_at=anchor_observed_at,
                refreshed_at=refreshed_at,
                risk_score=risk_score_f,
                risk_level=risk_level,
                risk_trend=risk_trend,
                metric_latest=metric_latest,
                symptom_summary=symptom_summary or {"severe": 0, "moderate": 0, "mild": 0},
                symptom_items=symptom_items or [],
                source_status=source_status,
                data_freshness=_data_freshness(anchor_observed_at, refreshed_at, now),
                ack_status=ack_status,
                acknowledged_by=str(acknowledged_by) if acknowledged_by is not None else None,
                acknowledged_at=acknowledged_at,
                ack_comment=ack_comment,
                actions=actions,
            )
        )

    patients = _sort_patients(patients, sort)

    return LandingResponse(
        status="ok",
        message=f"Loaded {len(patients)} patient(s).",
        role=role,
        generated_at=now,
        filters=filters,
        window=window_meta,
        patients=patients,
    )
