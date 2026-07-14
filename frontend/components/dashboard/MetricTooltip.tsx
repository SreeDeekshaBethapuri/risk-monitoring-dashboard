"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { RISK_COLOR_VAR, type HoverResponse } from "@/types/dashboard";
import { formatMetricValue } from "./MetricCell";
import { Sparkline } from "./Sparkline";

function formatStat(metricKey: string | null, value: number | null): string {
  if (value == null) return "—";
  return metricKey ? formatMetricValue(metricKey, value) : `${value}`;
}

interface MetricTooltipProps {
  anchorRect: DOMRect;
  loading: boolean;
  data: HoverResponse | null;
  showCloseButton: boolean;
  onClose: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

export function MetricTooltip({
  anchorRect,
  loading,
  data,
  showCloseButton,
  onClose,
  onMouseEnter,
  onMouseLeave,
}: MetricTooltipProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: anchorRect.bottom + 8, left: anchorRect.left });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ttH = el.offsetHeight || 280;
    const ttW = el.offsetWidth || 310;
    const spaceAbove = anchorRect.top;
    const top = spaceAbove >= ttH + 12 ? anchorRect.top - ttH - 8 : anchorRect.bottom + 8;
    let left = anchorRect.left;
    if (left + ttW > window.innerWidth - 12) left = window.innerWidth - ttW - 12;
    if (left < 8) left = 8;
    setPosition({ top, left });
  }, [anchorRect]);

  const severityColor = data?.severity ? RISK_COLOR_VAR[data.severity] ?? "var(--rmd-text2)" : "var(--rmd-text2)";
  const notFound = !loading && (!data || data.status === "not_found");

  return (
    <div
      ref={ref}
      className="tooltip visible"
      style={{ top: position.top, left: position.left }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {showCloseButton && (
        <button type="button" className="tooltip-close" onClick={onClose} aria-label="Close">
          ×
        </button>
      )}

      {loading && <div className="tooltip-metric-label">Loading…</div>}

      {notFound && (
        <>
          <div className="tooltip-header">
            <span className="tooltip-metric-label">{data?.metric_key ?? "Metric"}</span>
          </div>
          <div className="bucket-tooltip-empty">No trend data available.</div>
        </>
      )}

      {!loading && data && data.status === "ok" && (
        <>
          <div className="tooltip-header">
            <span className="tooltip-metric-label">{data.label}</span>
            <span className="tooltip-time-label">{data.window_key}</span>
          </div>
          <Sparkline
            values={data.series_values}
            normalMin={data.normal_min}
            normalMax={data.normal_max}
            baseline={data.baseline_value}
            color={severityColor}
          />
          <div className="tooltip-stats-row">
            <div className="tooltip-stat">
              <div className="tooltip-stat-label">Min</div>
              <div className="tooltip-stat-value">{formatStat(data.metric_key, data.min_value)}</div>
            </div>
            <div className="tooltip-stat">
              <div className="tooltip-stat-label">Max</div>
              <div className="tooltip-stat-value">{formatStat(data.metric_key, data.max_value)}</div>
            </div>
            <div className="tooltip-stat">
              <div className="tooltip-stat-label">Avg</div>
              <div className="tooltip-stat-value">{formatStat(data.metric_key, data.avg_value)}</div>
            </div>
            <div className="tooltip-stat">
              <div className="tooltip-stat-label">Current</div>
              <div className="tooltip-stat-value" style={{ color: severityColor }}>
                {formatStat(data.metric_key, data.current_value)}
              </div>
            </div>
          </div>
          {data.baseline_value != null && (
            <div className="tooltip-delta-row" style={{ color: severityColor }}>
              Baseline: {formatStat(data.metric_key, data.baseline_value)}
            </div>
          )}
          {(data.normal_min != null || data.normal_max != null) && (
            <div className="tooltip-relation">
              Normal range: {data.normal_min ?? "—"}–{data.normal_max ?? "—"} {data.unit}
            </div>
          )}
          {data.comparison_text && <div className="tooltip-relation">{data.comparison_text}</div>}
        </>
      )}
    </div>
  );
}
