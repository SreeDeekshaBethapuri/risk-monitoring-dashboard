"use client";

import { useMemo, useRef, useState } from "react";

import { RISK_COLOR_VAR, type PatientMetric, type RiskTimelinePoint } from "@/types/dashboard";
import { formatMetricValue } from "@/components/dashboard/MetricCell";

const GRAPH_HEIGHT = 240;
const OVERLAY_COLOR = "var(--rmd-blue)";
const GRID_FRACTIONS = [0, 0.25, 0.5, 0.75, 1];

// Mirrors backend/app/services/risk_levels.py's RISK_LEVEL_THRESHOLDS —
// used only to tint the chart line/fill by severity. The authoritative
// risk level shown elsewhere on the page (RiskStoryCard's "Current
// status") always comes from the backend's current_risk.level; this is
// a decorative classification of the graph's own already-fetched score
// values, not a new data source.
function riskLevelFromScore(score: number): string {
  if (score >= 0.85) return "critical";
  if (score >= 0.6) return "high";
  if (score >= 0.3) return "mild";
  if (score >= 0.15) return "low";
  return "stable";
}

const AREA_FILL_COLOR: Record<string, string> = {
  critical: "rgba(226,75,74,.18)",
  high: "rgba(239,159,39,.18)",
  mild: "rgba(250,199,117,.22)",
  low: "rgba(151,196,89,.18)",
  stable: "rgba(29,158,117,.16)",
};

// A very faint full-height wash (same severity hue, much lower alpha)
// behind the gridlines/area/line so the chart always reads as a themed
// canvas — never a stark blank rectangle — even when the actual line
// sits low for a stable/low-risk patient.
const CHART_WASH_COLOR: Record<string, string> = {
  critical: "rgba(226,75,74,.05)",
  high: "rgba(239,159,39,.05)",
  mild: "rgba(250,199,117,.06)",
  low: "rgba(151,196,89,.05)",
  stable: "rgba(29,158,117,.045)",
};

const GRIDLINE_COLOR = "rgba(15,23,42,.08)";

function formatPointTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

interface RiskTimelineGraphProps {
  points: RiskTimelinePoint[];
  overlayMetric: PatientMetric | null;
}

export function RiskTimelineGraph({ points, overlayMetric }: RiskTimelineGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ left: 0, top: 0 });

  const width = 640;
  const padX = 8;
  const plotWidth = width - padX * 2;

  const fx = (i: number) => (points.length <= 1 ? width / 2 : padX + (i * plotWidth) / (points.length - 1));
  const fy = (score: number) => GRAPH_HEIGHT - Math.max(0, Math.min(1, score)) * (GRAPH_HEIGHT - 20) - 10;

  const overlayByTimestamp = useMemo(() => {
    if (!overlayMetric) return null;
    const map = new Map<string, number>();
    overlayMetric.points.forEach((p) => map.set(p.observed_at, p.value));
    return map;
  }, [overlayMetric]);

  const overlayNormalized = useMemo(() => {
    if (!overlayMetric || !overlayByTimestamp) return null;
    const values = overlayMetric.points.map((p) => p.value);
    if (!values.length) return null;
    const min = overlayMetric.stats?.min ?? Math.min(...values);
    const max = overlayMetric.stats?.max ?? Math.max(...values);
    const range = max - min || 1;
    return { min, max, range };
  }, [overlayMetric, overlayByTimestamp]);

  if (!points.length) {
    return <div className="rmc-empty">No risk timeline data available for this window.</div>;
  }

  const latestSeverity = riskLevelFromScore(points[points.length - 1].score);
  const lineColor = RISK_COLOR_VAR[latestSeverity] ?? "var(--rmd-text)";
  const areaColor = AREA_FILL_COLOR[latestSeverity] ?? AREA_FILL_COLOR.stable;
  const washColor = CHART_WASH_COLOR[latestSeverity] ?? CHART_WASH_COLOR.stable;

  const riskPath = points.map((p, i) => `${fx(i)},${fy(p.score)}`).join(" ");
  const areaPoints = `${fx(0)},${fy(0)} ${riskPath} ${fx(points.length - 1)},${fy(0)}`;

  const overlayCoords: { x: number; y: number }[] = [];
  if (overlayByTimestamp && overlayNormalized) {
    points.forEach((p, i) => {
      const raw = overlayByTimestamp.get(p.observed_at);
      if (raw == null) return;
      const normalized = (raw - overlayNormalized.min) / overlayNormalized.range;
      overlayCoords.push({ x: fx(i), y: fy(normalized) });
    });
  }
  const overlayPath = overlayCoords.map((c) => `${c.x},${c.y}`).join(" ");

  function handleMouseMove(e: React.MouseEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    let nearestDist = Infinity;
    points.forEach((_, i) => {
      const dist = Math.abs(fx(i) - relX);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = i;
      }
    });
    setHoverIndex(nearest);
    if (containerRef.current) {
      const containerRect = containerRef.current.getBoundingClientRect();
      setTooltipPos({
        left: Math.min(e.clientX - containerRect.left + 12, containerRect.width - 220),
        top: Math.max(e.clientY - containerRect.top - 100, 0),
      });
    }
  }

  const hoverPoint = hoverIndex != null ? points[hoverIndex] : null;

  return (
    <div ref={containerRef} className="risk-graph-wrap">
      {overlayMetric && (
        <div className="overlay-chips">
          <span className="overlay-chip">
            <span className="overlay-chip-swatch" style={{ background: OVERLAY_COLOR }} />
            {overlayMetric.label} overlaid
          </span>
        </div>
      )}
      <div className="risk-graph-svg-wrap">
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${width} ${GRAPH_HEIGHT}`}
          preserveAspectRatio="none"
          style={{ display: "block", cursor: "crosshair" }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIndex(null)}
        >
          <rect x={padX} y={fy(1)} width={plotWidth} height={fy(0) - fy(1)} fill={washColor} />
          {GRID_FRACTIONS.map((f) => (
            <line
              key={f}
              x1={padX}
              y1={fy(f)}
              x2={width - padX}
              y2={fy(f)}
              stroke={GRIDLINE_COLOR}
              strokeWidth={1}
            />
          ))}
          <polygon points={areaPoints} fill={areaColor} stroke="none" />
          <polyline points={riskPath} fill="none" stroke={lineColor} strokeWidth={2.5} />
          {overlayCoords.length > 1 && (
            <polyline points={overlayPath} fill="none" stroke={OVERLAY_COLOR} strokeWidth={2} strokeDasharray="5,4" />
          )}
          {hoverIndex != null && (
            <line
              x1={fx(hoverIndex)}
              y1={0}
              x2={fx(hoverIndex)}
              y2={GRAPH_HEIGHT}
              stroke="var(--rmd-border2)"
              strokeWidth={1}
            />
          )}
          {points.map((p, i) => (
            <circle key={p.observed_at} cx={fx(i)} cy={fy(p.score)} r={hoverIndex === i ? 4 : 2.5} fill={lineColor} />
          ))}
        </svg>
        <div className="risk-graph-yaxis">
          {GRID_FRACTIONS.map((f) => (
            <span key={f} className="risk-graph-yaxis-label" style={{ top: `${(fy(f) / GRAPH_HEIGHT) * 100}%` }}>
              {Math.round(f * 100)}
            </span>
          ))}
        </div>
      </div>

      {hoverPoint && (
        <div className="graph-hover-tooltip visible" style={{ left: tooltipPos.left, top: tooltipPos.top }}>
          <div className="graph-hover-title">{hoverPoint.hover?.label ?? formatPointTime(hoverPoint.observed_at)}</div>
          <div className="graph-hover-row">
            <span>Risk score</span>
            <strong>{Math.round(hoverPoint.score * 100)}</strong>
          </div>
          {overlayMetric &&
            hoverPoint.hover?.metric_values[overlayMetric.metric_key] &&
            (() => {
              const mv = hoverPoint.hover.metric_values[overlayMetric.metric_key];
              const color = mv.severity ? RISK_COLOR_VAR[mv.severity] ?? "var(--rmd-text2)" : "var(--rmd-text2)";
              return (
                <div className="graph-hover-row">
                  <span>{overlayMetric.label}</span>
                  <strong style={{ color }}>
                    {formatMetricValue(overlayMetric.metric_key, mv.value)} {mv.unit ?? ""}
                  </strong>
                </div>
              );
            })()}
          {hoverPoint.hover && hoverPoint.hover.top_drivers.length > 0 && (
            <div className="graph-hover-drivers">Top drivers: {hoverPoint.hover.top_drivers.join(", ")}</div>
          )}
          {hoverPoint.hover && hoverPoint.hover.symptom_flags.length > 0 && (
            <div className="graph-hover-drivers">Symptoms: {hoverPoint.hover.symptom_flags.join(", ")}</div>
          )}
        </div>
      )}
    </div>
  );
}
