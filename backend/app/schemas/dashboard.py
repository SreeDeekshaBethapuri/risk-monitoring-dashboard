from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ActionFlags(BaseModel):
    can_view_details: bool
    can_comment: bool
    can_acknowledge: bool
    can_open_signal_explorer: bool
    can_view_data_status: bool


class PatientLandingRow(BaseModel):
    patient_device_id: str
    patient_label: str
    ward: str | None = None
    window_key: str
    snapshot_window_start: datetime | None = None
    snapshot_window_end: datetime | None = None
    anchor_at: datetime | None = None
    refreshed_at: datetime
    risk_score: float | None = None
    risk_level: str | None = None
    risk_trend: str | None = None
    metric_latest: dict[str, Any] = Field(default_factory=dict)
    symptom_summary: dict[str, Any] = Field(default_factory=dict)
    symptom_items: list[Any] = Field(default_factory=list)
    source_status: dict[str, str] = Field(default_factory=dict)
    data_freshness: dict[str, Any] = Field(default_factory=dict)
    ack_status: str | None = None
    acknowledged_by: str | None = None
    acknowledged_at: datetime | None = None
    ack_comment: str | None = None
    actions: ActionFlags


class LandingFilters(BaseModel):
    window: str
    risk: str
    sort: str
    search: str | None = None
    source: str
    role: str


class LandingResponse(BaseModel):
    status: Literal["ok", "schema_not_mapped"]
    message: str
    role: str
    generated_at: datetime
    filters: LandingFilters
    window: dict[str, Any]
    patients: list[PatientLandingRow] = Field(default_factory=list)


class HoverResponse(BaseModel):
    status: Literal["ok", "not_found"]
    message: str
    patient_device_id: str | None = None
    window_key: str | None = None
    metric_key: str | None = None
    label: str | None = None
    unit: str | None = None
    current_value: float | None = None
    min_value: float | None = None
    max_value: float | None = None
    avg_value: float | None = None
    baseline_value: float | None = None
    severity: str | None = None
    trend: str | None = None
    normal_min: float | None = None
    normal_max: float | None = None
    series_values: list[float] = Field(default_factory=list)
    series_timestamps: list[datetime] = Field(default_factory=list)
    comparison_text: str | None = None
    refreshed_at: datetime | None = None
