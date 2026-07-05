from typing import Literal

from fastapi import APIRouter

from app.schemas.dashboard import HoverResponse, LandingResponse
from app.services import hover_service, landing_service
from app.services.dashboard_windows import WindowParam

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])

RiskParam = Literal["all", "critical", "high", "mild", "low", "stable"]
SortParam = Literal["risk", "name", "id", "updated"]
SourceParam = Literal["all", "vitalstream", "fitbit", "symptoms"]
RoleParam = Literal["clinician", "research_ops"]
MetricKeyParam = Literal["hr", "sys_bp", "dia_bp", "map", "rr", "co", "steps", "sleep_hours"]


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
