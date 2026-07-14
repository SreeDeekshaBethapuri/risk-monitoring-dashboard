from datetime import datetime

from pydantic import BaseModel, Field


class AvailableSignal(BaseModel):
    metric_key: str
    label: str
    unit: str | None = None
    group: str
    source: str = "vitalstream"


class SignalPoint(BaseModel):
    """One plotted point. min/max/count are populated only when
    aggregation != 'raw' — value is always the plotted number (the raw
    reading, or the bucket average when aggregated)."""

    observed_at: datetime
    value: float
    min: float | None = None
    max: float | None = None
    count: int | None = None


class SignalStats(BaseModel):
    latest: float | None = None
    min: float | None = None
    max: float | None = None
    avg: float | None = None
    count: int = 0


class SignalSeries(BaseModel):
    metric_key: str
    label: str
    unit: str | None = None
    group: str
    points: list[SignalPoint] = Field(default_factory=list)
    stats: SignalStats


class PatientSignalsResponse(BaseModel):
    patient_device_id: str
    source: str
    window: str
    aggregation: str
    available_metrics: list[AvailableSignal] = Field(default_factory=list)
    series: list[SignalSeries] = Field(default_factory=list)
    # Always [] for this MVP — no risk overlay computed for Signals yet
    # (explicitly non-blocking per plan); reserved for a fast-follow.
    risk_timeline: list[dict] = Field(default_factory=list)
