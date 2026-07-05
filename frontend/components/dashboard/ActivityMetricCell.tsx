"use client";

import { RISK_COLOR_VAR, TREND_SYMBOL, type MetricCellData } from "@/types/dashboard";
import { formatMetricValue } from "./MetricCell";

interface ActivityMetricCellProps {
  metricKey: "steps" | "sleep_hours";
  data: MetricCellData | undefined;
  patientDeviceId: string;
  domainStart?: boolean;
  onMouseEnter?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onMouseLeave?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
}

function fillColorFor(percentOfReference: number): string {
  if (percentOfReference < 60) return "var(--rmd-critical)";
  if (percentOfReference < 85) return "var(--rmd-high)";
  return "#16a34a";
}

export function ActivityMetricCell({
  metricKey,
  data,
  patientDeviceId,
  domainStart,
  onMouseEnter,
  onMouseLeave,
  onClick,
}: ActivityMetricCellProps) {
  const severityColor = data?.severity ? RISK_COLOR_VAR[data.severity] ?? "var(--rmd-text3)" : "var(--rmd-text3)";
  const trendSymbol = data?.trend ? TREND_SYMBOL[data.trend] ?? "" : "";
  const pct = data?.percent_of_reference ?? null;

  return (
    <td className={`metric-cell${domainStart ? " domain-activity-start" : ""}`}>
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
        <div className="activity-stack">
          <div className="activity-top">
            <span className="metric-value">{formatMetricValue(metricKey, data?.value)}</span>
          </div>
          {pct != null && (
            <>
              <div className="baseline-bar">
                <div
                  className="baseline-fill"
                  style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: fillColorFor(pct) }}
                />
              </div>
              <div className="baseline-sub">{Math.round(pct)}% of reference</div>
            </>
          )}
        </div>
      </div>
    </td>
  );
}
