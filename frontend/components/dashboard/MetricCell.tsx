"use client";

import { RISK_COLOR_VAR, TREND_SYMBOL, type MetricCellData, type MetricKey } from "@/types/dashboard";

/** Shared across MetricCell/ActivityMetricCell/MetricTooltip so a given
 * metric always renders the same way everywhere. */
export function formatMetricValue(metricKey: string, value: number | null | undefined): string {
  if (value == null) return "—";
  switch (metricKey) {
    case "steps":
      return Math.round(value).toLocaleString();
    case "sleep_hours":
      return `${value.toFixed(1)}h`;
    case "co":
      return value.toFixed(1);
    default:
      return `${Math.round(value)}`;
  }
}

type DomainStart = "cardio" | "resp";

interface MetricCellProps {
  metricKey: MetricKey;
  data: MetricCellData | undefined;
  patientDeviceId: string;
  domainStart?: DomainStart;
  onMouseEnter?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onMouseLeave?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
}

const DOMAIN_CLASS: Record<DomainStart, string> = {
  cardio: " domain-cardio-start",
  resp: " domain-resp-start",
};

export function MetricCell({
  metricKey,
  data,
  patientDeviceId,
  domainStart,
  onMouseEnter,
  onMouseLeave,
  onClick,
}: MetricCellProps) {
  const severityColor = data?.severity ? RISK_COLOR_VAR[data.severity] ?? "var(--rmd-text3)" : "var(--rmd-text3)";
  const trendSymbol = data?.trend ? TREND_SYMBOL[data.trend] ?? "" : "";

  return (
    <td className={`metric-cell${domainStart ? DOMAIN_CLASS[domainStart] : ""}`}>
      <div
        className="cell-wrap"
        style={{ cursor: "pointer" }}
        data-pid={patientDeviceId}
        data-key={metricKey}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onClick={onClick}
      >
        {trendSymbol && (
          <span className="risk-symbol" style={{ color: severityColor }}>
            {trendSymbol}
          </span>
        )}
        <div className="metric-stack">
          <span className="metric-value">{formatMetricValue(metricKey, data?.value)}</span>
          <span className="metric-meta">current</span>
        </div>
      </div>
    </td>
  );
}
