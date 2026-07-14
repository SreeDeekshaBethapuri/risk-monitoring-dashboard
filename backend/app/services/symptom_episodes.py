"""Elevated symptom-period derivation.

Pure, no database access. "Elevated symptom period" (exploratory
terminology — never "clinical episode", "diagnosis", or "confirmed
symptom onset") describes a run of consecutive-enough same-symptom
readings at or above a caller-chosen severity threshold on the 1-5
scale (see app/services/signal_data.py's SIGNAL_META /
SEVERITY_SYMPTOM_KEYS — this module never runs on the 3 binary
Behavioral keys, which the caller must exclude before calling in).
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Sequence

MIN_THRESHOLD = 1
MAX_THRESHOLD = 5
DEFAULT_THRESHOLD = 4

# Derived from the repo's actual symptom sampling cadence: a clean
# synthetic patient's severity-symptom surveys land exactly once every
# 24h (see seed_synthetic_landing_data.sql's "one synthetic survey
# response per day per symptom" design, confirmed live against
# patient_device_id=6's fatigue readings — 14 consecutive daily
# readings, zero gaps). 36h = 1.5x that cadence: large enough that two
# consecutive daily elevated readings merge into one period, small
# enough that a fully skipped day (~48h gap) still splits into two
# periods rather than silently bridging a real reporting gap. This
# must be revisited if symptom collection frequency changes — it is a
# function of today's daily-survey cadence, not a universal constant.
DEFAULT_GAP_TOLERANCE = timedelta(hours=36)

# Cap on how far display_end_at may extend past the last confirmed
# elevated reading when there's no below-threshold reading to anchor
# it to (see _finalize below) — a fixed ceiling independent of
# gap_tolerance so a caller passing a very large gap_tolerance can't
# blow up the shaded region.
MAX_DISPLAY_EXTENSION = timedelta(hours=12)


@dataclass(frozen=True)
class SymptomReading:
    observed_at: datetime
    score: float


@dataclass(frozen=True)
class ElevatedSymptomPeriod:
    symptom_key: str
    label: str
    threshold: int
    first_elevated_at: datetime
    last_elevated_at: datetime
    # Visualization boundary only — see the module docstring and the
    # comment in _finalize(). Never treat this as an assertion that the
    # symptom was actually present for the full displayed span.
    display_end_at: datetime
    peak_score: float
    peak_at: datetime
    reading_count: int
    is_open_at_range_end: bool


def _validate_threshold(threshold: int) -> None:
    if not (MIN_THRESHOLD <= threshold <= MAX_THRESHOLD):
        raise ValueError(f"threshold must be between {MIN_THRESHOLD} and {MAX_THRESHOLD} inclusive, got {threshold}")


def _validate_gap_tolerance(gap_tolerance: timedelta) -> None:
    if gap_tolerance <= timedelta(0):
        raise ValueError(f"gap_tolerance must be a positive duration, got {gap_tolerance}")


def _normalize(readings: Sequence[SymptomReading] | Sequence[tuple[datetime, float]]) -> list[tuple[datetime, float]]:
    pairs = [
        (r.observed_at, r.score) if isinstance(r, SymptomReading) else (r[0], r[1])
        for r in readings
    ]
    return sorted(pairs, key=lambda pair: pair[0])


def compute_elevated_symptom_periods(
    symptom_key: str,
    label: str,
    readings: Sequence[SymptomReading] | Sequence[tuple[datetime, float]],
    threshold: int = DEFAULT_THRESHOLD,
    gap_tolerance: timedelta = DEFAULT_GAP_TOLERANCE,
    range_end: datetime | None = None,
) -> list[ElevatedSymptomPeriod]:
    """Groups readings >= threshold into elevated_symptom_periods.

    Processes every reading in chronological order, including
    below-threshold ones — they are never filtered out before
    grouping, because a below-threshold reading is itself a
    period-closing signal (rule 3 below), not just noise to discard.

    Rules (in order of precedence per reading):
    1. score >= threshold, no period active -> start a new period.
    2. score >= threshold, period active, gap from the previous
       *included* reading <= gap_tolerance -> continue the period.
    3. score >= threshold, period active, gap > gap_tolerance -> close
       the old period, start a new one at this reading.
    4. score < threshold -> close any active period immediately (this
       is what makes a single below-threshold reading split two
       elevated readings even when they'd otherwise be within
       gap_tolerance of each other).
    5. Any period still open when readings run out is closed at end of
       input and flagged is_open_at_range_end=True.

    range_end (optional): the resolved request/graph end boundary,
    used only to clamp display_end_at (see _finalize) — never affects
    grouping itself.
    """
    _validate_threshold(threshold)
    _validate_gap_tolerance(gap_tolerance)

    normalized = _normalize(readings)

    def _finalize(indices: list[int], is_open: bool) -> ElevatedSymptomPeriod:
        group = [normalized[i] for i in indices]
        peak_score = max(score for _, score in group)
        # Tie handling: earliest timestamp wins. `group` is time-sorted
        # ascending, so the first match is already the earliest.
        peak_at = next(t for t, score in group if score == peak_score)
        first_elevated_at = group[0][0]
        last_elevated_at = group[-1][0]

        # display_end_at: a visualization-only boundary, never an
        # assertion of confirmed symptom duration past the last actual
        # elevated reading (last_elevated_at, stored separately above,
        # is always the real thing). Conservative rule: if the very
        # next observation in the input (elevated or not) is
        # below-threshold, its timestamp is a real, observed signal
        # that severity had already dropped by then, so use it as the
        # shading boundary. Otherwise (no next reading, or the next
        # reading is itself elevated and starting a new period after a
        # gap) there's no observed drop to anchor to, so extend by a
        # small fixed cap instead of guessing.
        next_idx = indices[-1] + 1
        if next_idx < len(normalized):
            next_observed_at, next_score = normalized[next_idx]
        else:
            next_observed_at, next_score = None, None

        if next_observed_at is not None and next_score < threshold:
            display_end_at = next_observed_at
        else:
            display_end_at = last_elevated_at + min(MAX_DISPLAY_EXTENSION, gap_tolerance / 2)

        if range_end is not None and display_end_at > range_end:
            display_end_at = range_end
        if display_end_at < last_elevated_at:
            display_end_at = last_elevated_at

        return ElevatedSymptomPeriod(
            symptom_key=symptom_key,
            label=label,
            threshold=threshold,
            first_elevated_at=first_elevated_at,
            last_elevated_at=last_elevated_at,
            display_end_at=display_end_at,
            peak_score=peak_score,
            peak_at=peak_at,
            reading_count=len(group),
            is_open_at_range_end=is_open,
        )

    periods: list[ElevatedSymptomPeriod] = []
    active_indices: list[int] = []

    for i, (observed_at, score) in enumerate(normalized):
        if score >= threshold:
            if not active_indices:
                active_indices = [i]
            else:
                gap = observed_at - normalized[active_indices[-1]][0]
                if gap <= gap_tolerance:
                    active_indices.append(i)
                else:
                    periods.append(_finalize(active_indices, is_open=False))
                    active_indices = [i]
        else:
            if active_indices:
                periods.append(_finalize(active_indices, is_open=False))
                active_indices = []

    if active_indices:
        periods.append(_finalize(active_indices, is_open=True))

    return periods
