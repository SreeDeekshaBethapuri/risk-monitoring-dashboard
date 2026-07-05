"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { RISK_COLOR_VAR, type HoverResponse } from "@/types/dashboard";
import { formatMetricValue } from "./MetricCell";

const SPARKLINE_WIDTH = 278;
const SPARKLINE_HEIGHT = 90;

function formatStat(metricKey: string | null, value: number | null): string {
  if (value == null) return "—";
  return metricKey ? formatMetricValue(metricKey, value) : `${value}`;
}

function Sparkline({
  values,
  normalMin,
  normalMax,
  baseline,
  color,
}: {
  values: number[];
  normalMin: number | null;
  normalMax: number | null;
  baseline: number | null;
  color: string;
}) {
  if (!values.length) {
    return (
      <div
        style={{
          height: SPARKLINE_HEIGHT,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "var(--rmd-text3)",
          fontSize: 11,
        }}
      >
        No trend data available.
      </div>
    );
  }

  const bounds = [...values, normalMin, normalMax, baseline].filter(
    (v): v is number => v != null
  );
  const min = Math.min(...bounds);
  const max = Math.max(...bounds);
  const range = max - min || 1;
  const fy = (v: number) => SPARKLINE_HEIGHT - ((v - min) / range) * SPARKLINE_HEIGHT;
  const fx = (i: number) =>
    values.length <= 1 ? SPARKLINE_WIDTH / 2 : (i * SPARKLINE_WIDTH) / (values.length - 1);
  const points = values.map((v, i) => `${fx(i)},${fy(v)}`).join(" ");

  return (
    <svg
      width={SPARKLINE_WIDTH}
      height={SPARKLINE_HEIGHT}
      viewBox={`0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}`}
      style={{ display: "block" }}
    >
      {normalMin != null && normalMax != null && (
        <rect
          x={0}
          y={fy(normalMax)}
          width={SPARKLINE_WIDTH}
          height={Math.max(fy(normalMin) - fy(normalMax), 0)}
          fill="rgba(37,99,235,.12)"
          stroke="rgba(37,99,235,.3)"
        />
      )}
      {baseline != null && (
        <line
          x1={0}
          y1={fy(baseline)}
          x2={SPARKLINE_WIDTH}
          y2={fy(baseline)}
          stroke="#94a3b8"
          strokeWidth={1.5}
          strokeDasharray="4,3"
        />
      )}
      <polyline points={points} fill="none" stroke={color} strokeWidth={2} />
      <circle cx={fx(0)} cy={fy(values[0])} r={3} fill={color} />
      <circle cx={fx(values.length - 1)} cy={fy(values[values.length - 1])} r={3} fill={color} />
    </svg>
  );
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
