from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Query

from app.schemas.dashboard import HoverResponse, LandingResponse
from app.schemas.patient_detail import PatientDetailResponse
from app.schemas.patient_signals import PatientSignalsResponse
from app.schemas.signal_explorer import SignalExplorerResponse
from app.services import (
    hover_service,
    landing_service,
    patient_detail_service,
    patient_signals_service,
    signal_explorer_service,
)
from app.services.dashboard_windows import WindowParam
from app.services.patient_detail_windows import PatientDetailWindowParam
from app.services.signal_aggregation import SignalAggregationParam

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])

RiskParam = Literal["all", "critical", "high", "mild", "low", "stable"]
SortParam = Literal["risk", "name", "id", "updated"]
SourceParam = Literal["all", "vitalstream", "fitbit", "symptoms"]
RoleParam = Literal["clinician", "research_ops"]
MetricKeyParam = Literal["hr", "sys_bp", "dia_bp", "map", "rr", "co", "steps", "sleep_hours"]
# Temporary signal-explorer endpoint's aggregation vocabulary: the
# existing /signals endpoint's explicit values, plus "auto". See
# app/services/signal_explorer_service.py's RESOLUTION_LADDER for the
# finer intermediate rungs "auto" can resolve to internally (1m/3h/6h)
# — those are never valid *requested* values here.
SignalExplorerAggregationParam = Literal["raw", "5m", "20m", "hourly", "daily", "auto"]


@router.get("/landing", response_model=LandingResponse)
def get_landing(
    role: RoleParam,
    window: WindowParam = "24h",
    risk: RiskParam = "all",
    sort: SortParam = "risk",
    search: str | None = None,
    source: SourceParam = "all",
) -> LandingResponse:
    return landing_service.get_landing_data(
        window=window, risk=risk, sort=sort, search=search, source=source, role=role
    )


@router.get("/landing/hover", response_model=HoverResponse)
def get_landing_hover(
    patient_device_id: int,
    metric_key: MetricKeyParam,
    window: WindowParam = "24h",
) -> HoverResponse:
    return hover_service.get_metric_hover(
        window=window, patient_device_id=patient_device_id, metric_key=metric_key
    )


@router.get("/patients/{patient_device_id}/details", response_model=PatientDetailResponse)
def get_patient_details(
    patient_device_id: int,
    role: RoleParam,
    window: PatientDetailWindowParam = "24h",
    source: SourceParam = "all",
    compare: str | None = None,
) -> PatientDetailResponse:
    return patient_detail_service.get_patient_detail(
        patient_device_id=patient_device_id, window=window, role=role, source=source, compare=compare
    )


@router.get("/patients/{patient_device_id}/signals", response_model=PatientSignalsResponse)
def get_patient_signals(
    patient_device_id: int,
    source: SourceParam = "vitalstream",
    window: PatientDetailWindowParam = "24h",
    aggregation: SignalAggregationParam = "raw",
    metrics: str | None = None,
) -> PatientSignalsResponse:
    """DEPRECATED — superseded by GET .../signal-explorer below. The
    Patient Detail Signals tab (frontend SignalsTab -> SignalExplorer)
    no longer calls this endpoint as of the Signal Explorer rollout; a
    repo-wide search confirmed no remaining in-repository caller
    (frontend, scripts, or docs). Kept in place, unmodified, in case an
    external/undiscovered consumer still depends on it — do not change
    its route, params, or response shape here. Candidate for removal in
    a future change once that's confirmed safe."""
    return patient_signals_service.get_patient_signals(
        patient_device_id=patient_device_id, source=source, window=window, aggregation=aggregation, metrics=metrics
    )


@router.get("/patients/{patient_device_id}/signal-explorer", response_model=SignalExplorerResponse)
def get_signal_explorer(
    patient_device_id: int,
    source: SourceParam = "all",
    metrics: str | None = None,
    window: PatientDetailWindowParam | None = None,
    start: datetime | None = None,
    end: datetime | None = None,
    anchor_ts: datetime | None = None,
    pre_hours: float = Query(48, gt=0),
    post_hours: float = Query(12, ge=0),
    aggregation: SignalExplorerAggregationParam = "auto",
    symptom_keys: str | None = None,
    symptom_threshold: int = Query(4, ge=1, le=5),
    symptom_gap_hours: float = Query(36, gt=0),
) -> SignalExplorerResponse:
    """Temporary endpoint for the advanced Signal Explorer (Patient
    Detail Signals tab upgrade). Does not affect GET .../signals above,
    which keeps its exact current route/params/response/behavior. See
    app/services/signal_explorer_service.py."""
    return signal_explorer_service.get_signal_explorer(
        patient_device_id=patient_device_id,
        source=source,
        metrics=metrics,
        window=window,
        start=start,
        end=end,
        anchor_ts=anchor_ts,
        pre_hours=pre_hours,
        post_hours=post_hours,
        aggregation=aggregation,
        symptom_keys=symptom_keys,
        symptom_threshold=symptom_threshold,
        symptom_gap_hours=symptom_gap_hours,
    )
