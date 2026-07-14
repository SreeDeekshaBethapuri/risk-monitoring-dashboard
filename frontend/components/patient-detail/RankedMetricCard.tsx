import { RISK_COLOR_VAR, TREND_SYMBOL, type PatientMetric } from "@/types/dashboard";
import { formatMetricValue } from "@/components/dashboard/MetricCell";
import { Sparkline } from "@/components/dashboard/Sparkline";

// Mirrors backend/app/services/hover_service.py's METRIC_META normal
// ranges. The patient-detail API doesn't return these (only the
// landing hover endpoint does), so this is a local, read-only copy of
// the same real clinical reference values, used purely to shade a
// reference band on this card's mini graph — not a new data source.
const NORMAL_RANGE: Record<string, [number, number | null]> = {
  hr: [60, 95],
  sys_bp: [90, 130],
  dia_bp: [60, 80],
  map: [70, 95],
  rr: [12, 18],
  co: [4.0, 8.5],
  steps: [3500, null],
  sleep_hours: [6.5, null],
};

// Mirrors the 5-tier severity palette already used for pills/values
// elsewhere on this card, translated to translucent fill/border pairs
// for the sparkline's reference band.
const SEVERITY_BAND: Record<string, { fill: string; border: string }> = {
  critical: { fill: "rgba(226,75,74,.14)", border: "rgba(226,75,74,.4)" },
  high: { fill: "rgba(239,159,39,.14)", border: "rgba(239,159,39,.4)" },
  mild: { fill: "rgba(250,199,117,.2)", border: "rgba(250,199,117,.5)" },
  low: { fill: "rgba(151,196,89,.14)", border: "rgba(151,196,89,.4)" },
  stable: { fill: "rgba(29,158,117,.14)", border: "rgba(29,158,117,.4)" },
};

interface RankedMetricCardProps {
  metric: PatientMetric;
  isOverlayed: boolean;
  onToggleOverlay: () => void;
}

// Mirrors backend/app/services/hover_service.py's _trend() (same
// diff-vs-first-point heuristic, same threshold) applied client-side
// to the metric's own already-fetched `points`, purely for the
// decorative trend arrow — no new data, no change to any displayed
// number.
function computeTrend(points: PatientMetric["points"]): "up" | "down" | "stable" | null {
  if (points.length < 2) return null;
  const first = points[0].value;
  const last = points[points.length - 1].value;
  const diff = last - first;
  const threshold = Math.max(Math.abs(first) * 0.03, 0.5);
  if (diff > threshold) return "up";
  if (diff < -threshold) return "down";
  return "stable";
}

function formatDelta(metricKey: string, value: number | null | undefined): { text: string; color: string } {
  if (value == null) return { text: "—", color: "var(--rmd-text2)" };
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  const color = value > 0 ? "var(--rmd-high)" : value < 0 ? "var(--rmd-stable)" : "var(--rmd-text2)";
  return { text: `${sign}${formatMetricValue(metricKey, Math.abs(value))}`, color };
}

export function RankedMetricCard({ metric, isOverlayed, onToggleOverlay }: RankedMetricCardProps) {
  const severityColor = metric.severity ? RISK_COLOR_VAR[metric.severity] ?? "var(--rmd-text2)" : "var(--rmd-text2)";
  const contrib = metric.contribution_score ?? 0;
  const trend = computeTrend(metric.points);
  const band = metric.severity ? SEVERITY_BAND[metric.severity] : undefined;
  const [normalMin, normalMax] = NORMAL_RANGE[metric.metric_key] ?? [null, null];
  const baseline = normalMin != null && normalMax != null ? (normalMin + normalMax) / 2 : normalMin;
  const delta = formatDelta(metric.metric_key, metric.stats?.vs_reference);

  return (
    <div className="ranked-metric-card">
      <div className="rmc-top-row">
        <div className="rmc-title-group">
          <span className="rmc-label">{metric.label}</span>
          {metric.severity && (
            <span className={`rmc-severity-pill ${metric.severity}`}>{metric.severity}</span>
          )}
          {trend && (
            <span className="rmc-trend-arrow" style={{ color: severityColor }}>
              {TREND_SYMBOL[trend] ?? ""}
            </span>
          )}
        </div>
        <button
          type="button"
          className={`rmc-overlay-toggle${isOverlayed ? " active" : ""}`}
          onClick={onToggleOverlay}
        >
          {isOverlayed ? "✓ Shown with risk" : "Show with risk"}
        </button>
      </div>

      <div className="rmc-current-row">
        Current:{" "}
        <strong>
          {formatMetricValue(metric.metric_key, metric.current_value)}
          {metric.unit ? ` ${metric.unit}` : ""}
        </strong>
        {metric.source && (
          <>
            {" "}| Source: {metric.source}
          </>
        )}
      </div>

      {metric.contribution_score != null && (
        <div className="contribution-bar-wrap">
          <div className="contribution-bar-label">
            <span>Contribution to risk score</span>
            <span style={{ fontWeight: 700, color: severityColor }}>{contrib}</span>
          </div>
          <div className="contribution-bar-track">
            <div className="contribution-bar-fill" style={{ width: `${contrib}%`, background: severityColor }} />
          </div>
        </div>
      )}

      <div className="rmc-graph-wrap">
        <Sparkline
          values={metric.points.map((p) => p.value)}
          normalMin={normalMin}
          normalMax={normalMax}
          baseline={baseline}
          color={severityColor}
          bandColor={band?.fill}
          bandBorderColor={band?.border}
        />
      </div>

      {metric.stats && (
        <div className="rmc-stats-row">
          <div className="rmc-stat">
            <div className="rmc-stat-label">Min</div>
            <div className="rmc-stat-value">{formatMetricValue(metric.metric_key, metric.stats.min)}</div>
          </div>
          <div className="rmc-stat">
            <div className="rmc-stat-label">Max</div>
            <div className="rmc-stat-value">{formatMetricValue(metric.metric_key, metric.stats.max)}</div>
          </div>
          <div className="rmc-stat">
            <div className="rmc-stat-label">Avg</div>
            <div className="rmc-stat-value">{formatMetricValue(metric.metric_key, metric.stats.avg)}</div>
          </div>
          <div className="rmc-stat">
            <div className="rmc-stat-label">Vs reference</div>
            <div className="rmc-stat-value" style={{ color: delta.color }}>
              {delta.text}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
