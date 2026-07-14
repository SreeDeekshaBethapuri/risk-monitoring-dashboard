import { RISK_COLOR_VAR, TREND_SYMBOL, type CurrentRisk } from "@/types/dashboard";

function formatUpdatedAt(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

interface RiskStoryCardProps {
  currentRisk: CurrentRisk;
}

export function RiskStoryCard({ currentRisk }: RiskStoryCardProps) {
  const riskColor = currentRisk.level ? RISK_COLOR_VAR[currentRisk.level] ?? "var(--rmd-text3)" : "var(--rmd-text3)";
  const displayScore = currentRisk.score != null ? Math.round(currentRisk.score * 100) : null;
  const trendSymbol = currentRisk.trend_label
    ? TREND_SYMBOL[currentRisk.trend_label.toLowerCase()] ?? ""
    : "";

  return (
    <div className="risk-story-card">
      <div className="risk-story-main">
        <span className="risk-story-score" style={{ color: riskColor }}>
          {displayScore ?? "—"}
        </span>
        <div>
          <div className="risk-story-meta-label">Current status</div>
          <div className="risk-story-level" style={{ color: riskColor }}>
            {currentRisk.level ?? "unknown"} {trendSymbol}
          </div>
          <div className="risk-story-caption">as of {formatUpdatedAt(currentRisk.updated_at)}</div>
        </div>
      </div>

      <div className="kpi-mini-grid">
        <div className="kpi-mini">
          <div className="kpi-mini-label">Trend</div>
          <div className="kpi-mini-value">{currentRisk.trend_label ?? "—"}</div>
        </div>
        <div className="kpi-mini">
          <div className="kpi-mini-label">Top driver</div>
          <div className="kpi-mini-value">{currentRisk.top_driver ?? "—"}</div>
        </div>
        <div className="kpi-mini">
          <div className="kpi-mini-label">Other drivers</div>
          <div className="kpi-mini-value">
            {currentRisk.drivers.length > 1 ? currentRisk.drivers.slice(1).join(", ") : "—"}
          </div>
        </div>
        <div className="kpi-mini">
          <div className="kpi-mini-label">Baseline</div>
          <div className="kpi-mini-value">{currentRisk.baseline_label ?? "—"}</div>
        </div>
      </div>
    </div>
  );
}
