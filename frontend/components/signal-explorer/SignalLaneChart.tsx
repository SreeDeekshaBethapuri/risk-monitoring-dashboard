"use client";

import type { ElevatedSymptomPeriod, SignalExplorerLane, SignalPoint, SymptomObservation } from "@/types/dashboard";
import { buildEnvelopePathPoints, computeYDomain, medianGapMs, splitIntoSegments, timestampToX, valueToY } from "./chartMath";
import {
  BEHAVIORAL_FIXED_DOMAIN,
  GAP_SPLIT_FACTOR,
  LANE_PAD_X,
  LANE_PAD_Y,
  LANE_PLOT_WIDTH,
  LANE_VIEWBOX_HEIGHT,
  LANE_VIEWBOX_WIDTH,
  SPARSE_POINT_THRESHOLD,
  SYMPTOM_FIXED_DOMAIN,
} from "./constants";
import { SignalCrosshair } from "./SignalCrosshair";
import { SymptomObservationLayer } from "./SymptomObservationLayer";
import { ElevatedSymptomPeriodLayer } from "./ElevatedSymptomPeriodLayer";
import { formatLaneValue, isBehavioralLane, isSymptomLane } from "./format";

const GRID_FRACTIONS = [0, 0.5, 1];

function pointTimeMs(p: SignalPoint): number {
  return Date.parse(p.observed_at);
}

interface SignalLaneChartProps {
  lane: SignalExplorerLane;
  domainStartMs: number;
  domainEndMs: number;
  hoverMs: number | null;
  symptomObservations: SymptomObservation[];
  elevatedPeriods: ElevatedSymptomPeriod[];
  anchorObservedAtMs: number | null;
  onAnchorRequest?: (observation: SymptomObservation) => void;
  onRemove: () => void;
}

/** One stacked lane: header (label/source/unit/latest) + its own SVG
 * body with an independent y-domain. Numeric lanes (VitalStream,
 * Fitbit, and the symptom trend line itself) share one rendering path;
 * symptom lanes additionally layer elevated-period shading (bottom)
 * and discrete observation markers (top) from the response's
 * dedicated symptom_observations / elevated_symptom_periods arrays —
 * never from lane.points alone, so the raw readings are never hidden
 * behind aggregation. */
export function SignalLaneChart({
  lane,
  domainStartMs,
  domainEndMs,
  hoverMs,
  symptomObservations,
  elevatedPeriods,
  anchorObservedAtMs,
  onAnchorRequest,
  onRemove,
}: SignalLaneChartProps) {
  const points = lane.points;
  const symptomLane = isSymptomLane(lane);
  const behavioralLane = isBehavioralLane(lane);

  const domain = behavioralLane
    ? BEHAVIORAL_FIXED_DOMAIN
    : symptomLane
      ? SYMPTOM_FIXED_DOMAIN
      : computeYDomain(points.flatMap((p) => (p.min != null && p.max != null ? [p.min, p.max] : [p.value])));

  const median = medianGapMs(points, pointTimeMs);
  const gapThreshold = median > 0 ? median * GAP_SPLIT_FACTOR : Infinity;
  const segments = splitIntoSegments(points, pointTimeMs, gapThreshold);

  const sparse = points.length > 0 && points.length <= SPARSE_POINT_THRESHOLD;
  const hasEnvelope = points.some((p) => p.min != null && p.max != null);

  const hoverX =
    hoverMs != null && hoverMs >= domainStartMs && hoverMs <= domainEndMs
      ? timestampToX(hoverMs, domainStartMs, domainEndMs, LANE_PLOT_WIDTH, LANE_PAD_X)
      : null;

  return (
    <div className="se-lane" data-metric-key={lane.metric_key}>
      <div className="se-lane-header">
        <div className="se-lane-heading">
          <span className="se-lane-label">{lane.label}</span>
          <span className="se-lane-badge">{lane.group}</span>
          {lane.unit && <span className="se-lane-unit">{lane.unit}</span>}
        </div>
        <div className="se-lane-meta">
          <span className="se-lane-latest">{formatLaneValue(lane, lane.stats.latest)}</span>
          <span className="se-lane-range">
            {domain.min != null && domain.max != null
              ? `${symptomLane ? domain.min : formatLaneValue(lane, domain.min)} – ${symptomLane ? domain.max : formatLaneValue(lane, domain.max)}`
              : null}
          </span>
          <button
            type="button"
            className="se-lane-remove"
            onClick={onRemove}
            aria-label={`Remove ${lane.label} from the explorer`}
            title="Remove this signal"
          >
            ×
          </button>
        </div>
      </div>

      {sparse && (
        <div className="se-lane-sparse-note" role="status">
          Sparse data — only {points.length} point{points.length === 1 ? "" : "s"} in this range.
        </div>
      )}

      <div className="se-lane-body">
        <div className="se-lane-axis" aria-hidden="true">
          <span className="se-lane-axis-max">{symptomLane ? domain.max : formatLaneValue(lane, domain.max)}</span>
          <span className="se-lane-axis-min">{symptomLane ? domain.min : formatLaneValue(lane, domain.min)}</span>
        </div>
        <svg
          className="se-lane-svg"
          viewBox={`0 0 ${LANE_VIEWBOX_WIDTH} ${LANE_VIEWBOX_HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${lane.label} (${lane.group}) chart, ${points.length} point${points.length === 1 ? "" : "s"}`}
        >
          {GRID_FRACTIONS.map((f) => (
            <line
              key={f}
              x1={LANE_PAD_X}
              y1={LANE_PAD_Y + f * (LANE_VIEWBOX_HEIGHT - LANE_PAD_Y * 2)}
              x2={LANE_VIEWBOX_WIDTH - LANE_PAD_X}
              y2={LANE_PAD_Y + f * (LANE_VIEWBOX_HEIGHT - LANE_PAD_Y * 2)}
              className="se-grid-line"
            />
          ))}

          {symptomLane && (
            <ElevatedSymptomPeriodLayer
              periods={elevatedPeriods}
              domainStartMs={domainStartMs}
              domainEndMs={domainEndMs}
              height={LANE_VIEWBOX_HEIGHT}
            />
          )}

          {segments.map((segment, segIndex) => {
            const screenPoints = segment.map((p) => ({
              x: timestampToX(pointTimeMs(p), domainStartMs, domainEndMs, LANE_PLOT_WIDTH, LANE_PAD_X),
              y: valueToY(p.value, domain.min, domain.max, LANE_VIEWBOX_HEIGHT, LANE_PAD_Y),
              yMin: p.min != null ? valueToY(p.min, domain.min, domain.max, LANE_VIEWBOX_HEIGHT, LANE_PAD_Y) : null,
              yMax: p.max != null ? valueToY(p.max, domain.min, domain.max, LANE_VIEWBOX_HEIGHT, LANE_PAD_Y) : null,
            }));
            const linePath = screenPoints.map((p) => `${p.x},${p.y}`).join(" ");
            const envelopePath =
              hasEnvelope && screenPoints.every((p) => p.yMin != null && p.yMax != null)
                ? buildEnvelopePathPoints(screenPoints.map((p) => ({ x: p.x, yMin: p.yMin as number, yMax: p.yMax as number })))
                : null;

            return (
              <g key={segIndex}>
                {envelopePath && <polygon points={envelopePath} className="se-lane-envelope" />}
                <polyline points={linePath} className="se-lane-line" fill="none" />
                {!symptomLane &&
                  screenPoints.map((p, i) => (
                    <circle key={i} cx={p.x} cy={p.y} r={sparse ? 4 : 2} className="se-lane-point" />
                  ))}
              </g>
            );
          })}

          {symptomLane && (
            <SymptomObservationLayer
              observations={symptomObservations}
              domainStartMs={domainStartMs}
              domainEndMs={domainEndMs}
              anchorObservedAtMs={anchorObservedAtMs}
              onAnchorRequest={onAnchorRequest}
            />
          )}

          {points.length === 0 && (
            <text x={LANE_VIEWBOX_WIDTH / 2} y={LANE_VIEWBOX_HEIGHT / 2} textAnchor="middle" className="se-lane-empty-text">
              No data in this range
            </text>
          )}

          <SignalCrosshair x={hoverX} height={LANE_VIEWBOX_HEIGHT} />
        </svg>
      </div>
    </div>
  );
}
