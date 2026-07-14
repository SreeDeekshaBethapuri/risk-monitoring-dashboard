from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.patient_signals import AvailableSignal, SignalPoint, SignalStats

RangeMode = Literal["window", "absolute", "anchor_relative"]


class SignalExplorerLane(BaseModel):
    metric_key: str
    label: str
    unit: str | None = None
    group: str
    source: str
    points: list[SignalPoint] = Field(default_factory=list)
    stats: SignalStats


class SymptomObservation(BaseModel):
    """One preserved individual symptom reading. Always returned
    alongside elevated_symptom_periods below, never replaced by it —
    see app/services/symptom_episodes.py."""

    symptom_key: str
    label: str
    observed_at: datetime
    score: float
    scale_min: int = 1
    scale_max: int = 5
    elevated: bool


class ElevatedSymptomPeriodOut(BaseModel):
    """Exploratory grouping only — never "clinical episode",
    "diagnosis", or "confirmed symptom onset". See
    app/services/symptom_episodes.py for the algorithm and the
    distinction between last_elevated_at (an actual observed elevated
    reading) and display_end_at (a visualization-only boundary)."""

    symptom_key: str
    label: str
    threshold: int
    first_elevated_at: datetime
    last_elevated_at: datetime
    display_end_at: datetime
    peak_score: float
    peak_at: datetime
    reading_count: int
    is_open_at_range_end: bool


class SignalExplorerResponse(BaseModel):
    patient_device_id: str
    source: str
    range_mode: RangeMode
    resolved_start: datetime | None = None
    resolved_end: datetime
    anchor_ts: datetime | None = None
    aggregation_requested: str
    resolution_used: str
    # None only when resolution_used == "raw" (no fixed bucket width).
    bucket_seconds: int | None = None
    available_metrics: list[AvailableSignal] = Field(default_factory=list)
    lanes: list[SignalExplorerLane] = Field(default_factory=list)
    symptom_observations: list[SymptomObservation] = Field(default_factory=list)
    elevated_symptom_periods: list[ElevatedSymptomPeriodOut] = Field(default_factory=list)
    symptom_threshold: int
    symptom_gap_hours: float
    warnings: list[str] = Field(default_factory=list)
