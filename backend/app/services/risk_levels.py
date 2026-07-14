# risk_score is stored as a 0-1 fraction. These cut points reproduce the
# prototype's 5-tier risk vocabulary (critical/high/mild/low/stable),
# whose sample data used a 0-100 display scale — thresholds below are
# that same shape scaled to 0-1. Adjust here once a real risk model
# defines its own bucketing.
#
# Shared by landing_service.py and patient_detail_service.py so the
# 5-tier bucketing (distinct from the DB's own stored 3-tier
# low/medium/high risk_level column) lives in exactly one place.
RISK_LEVEL_THRESHOLDS: list[tuple[str, float]] = [
    ("critical", 0.85),
    ("high", 0.60),
    ("mild", 0.30),
    ("low", 0.15),
]
RISK_LEVEL_ORDER: dict[str, int] = {"critical": 0, "high": 1, "mild": 2, "low": 3, "stable": 4}


def risk_level_from_score(risk_score: float | None) -> str | None:
    if risk_score is None:
        return None
    for level, threshold in RISK_LEVEL_THRESHOLDS:
        if risk_score >= threshold:
            return level
    return "stable"
