from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class PatientDetailPatient(BaseModel):
    patient_device_id: str
    display_name: str
    patient_code: str | None = None
    location_label: str | None = None


class PatientDetailWindow(BaseModel):
    key: str
    start_at: datetime | None = None
    end_at: datetime | None = None
    anchor_at: datetime | None = None
    label: str | None = None


class AvailableMetric(BaseModel):
    metric_key: str
    label: str
    source: str | None = None
    unit: str | None = None


class PatientDetailFilters(BaseModel):
    source: str
    available_sources: list[str] = Field(default_factory=list)
    available_metrics: list[AvailableMetric] = Field(default_factory=list)
    compare_metric_keys: list[str] = Field(default_factory=list)


class CurrentRisk(BaseModel):
    """The patient's latest known status — always sourced from the
    precomputed 24h landing snapshot, independent of the graph window
    below. See docs/database_api_map.md and the plan's decision #3/#12."""

    score: float | None = None
    level: str | None = None
    trend_label: str | None = None
    top_driver: str | None = None
    drivers: list[str] = Field(default_factory=list)
    updated_at: datetime | None = None
    baseline_label: str | None = None


class RiskTimelineHoverMetricValue(BaseModel):
    value: float
    unit: str | None = None
    severity: str | None = None


class RiskTimelineHover(BaseModel):
    label: str | None = None
    top_drivers: list[str] = Field(default_factory=list)
    symptom_flags: list[str] = Field(default_factory=list)
    metric_values: dict[str, RiskTimelineHoverMetricValue] = Field(default_factory=dict)


class RiskTimelinePoint(BaseModel):
    observed_at: datetime
    score: float
    hover: RiskTimelineHover | None = None


class MetricPoint(BaseModel):
    observed_at: datetime
    value: float
    normalized_value: float | None = None
    risk_score: float | None = None


class MetricStats(BaseModel):
    min: float | None = None
    max: float | None = None
    avg: float | None = None
    vs_reference: float | None = None


class PatientMetric(BaseModel):
    metric_key: str
    label: str
    unit: str | None = None
    source: str | None = None
    current_value: float | None = None
    severity: str | None = None
    # Heuristic display proxy (normalized deviation from the metric's
    # normal range midpoint) — not a real clinical attribution model.
    # See hover_service.METRIC_META and the plan's decision #9.
    contribution_score: float | None = None
    stats: MetricStats | None = None
    points: list[MetricPoint] = Field(default_factory=list)


class SymptomSummaryItem(BaseModel):
    name: str
    category: str | None = None
    current_label: str | None = None
    severe_count: int = 0
    present_count: int = 0
    low_none_count: int = 0


class RoleAction(BaseModel):
    key: str
    label: str
    enabled: bool
    reason: str | None = None


class PatientDetailResponse(BaseModel):
    patient: PatientDetailPatient
    window: PatientDetailWindow
    filters: PatientDetailFilters
    current_risk: CurrentRisk
    risk_timeline: list[RiskTimelinePoint] = Field(default_factory=list)
    metrics: list[PatientMetric] = Field(default_factory=list)
    symptoms: list[SymptomSummaryItem] = Field(default_factory=list)
    # No real behavioral/medication/adherence data source exists yet —
    # deliberately absent rather than fabricated. See plan decision #4.
    behavioral_summary: dict[str, Any] | None = None
    role_actions: list[RoleAction] = Field(default_factory=list)
