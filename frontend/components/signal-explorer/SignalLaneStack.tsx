"use client";

import { useRef, useState } from "react";

import type {
  ElevatedSymptomPeriod,
  SignalExplorerLane,
  SignalExplorerRangeMode,
  SymptomObservation,
} from "@/types/dashboard";
import { findNearestPointIndex, formatAbsoluteFull, formatAbsoluteTick, formatRelativeTime, isDragMeaningful, normalizeDragRange, xToTimestamp } from "./chartMath";
import { LANE_PAD_X, LANE_PLOT_WIDTH, LANE_VIEWBOX_WIDTH, MIN_DRAG_PX } from "./constants";
import { describeAggregatedPoint, describeSymptomObservation, formatLaneValue, isSymptomLane } from "./format";
import { SignalLaneChart } from "./SignalLaneChart";
import { SharedSignalTooltip, type TooltipRow } from "./SharedSignalTooltip";

const TICK_COUNT = 5;

interface SignalLaneStackProps {
  lanes: SignalExplorerLane[];
  domainStartMs: number;
  domainEndMs: number;
  rangeMode: SignalExplorerRangeMode;
  anchorMs: number | null;
  anchorSymptomKey: string | null;
  symptomObservationsByKey: Map<string, SymptomObservation[]>;
  elevatedPeriodsByKey: Map<string, ElevatedSymptomPeriod[]>;
  onAnchorRequest: (observation: SymptomObservation) => void;
  onDragZoom: (startMs: number, endMs: number) => void;
  onRemoveLane: (metricKey: string) => void;
}

/** Owns the one shared time domain, the shared x-axis, linked
 * hover/crosshair, the consolidated tooltip, and horizontal
 * drag-to-zoom — all computed once here (rather than per-lane) so
 * every lane's SVG stays a "dumb" renderer driven by props. Pointer
 * math is done in CSS-pixel space (relative to the plot wrapper) and
 * converted to/from the shared LANE_VIEWBOX_WIDTH coordinate space
 * that every lane's <svg viewBox> uses, so one conversion here is
 * valid for every lane underneath it. */
export function SignalLaneStack({
  lanes,
  domainStartMs,
  domainEndMs,
  rangeMode,
  anchorMs,
  anchorSymptomKey,
  symptomObservationsByKey,
  elevatedPeriodsByKey,
  onAnchorRequest,
  onDragZoom,
  onRemoveLane,
}: SignalLaneStackProps) {
  const plotRef = useRef<HTMLDivElement>(null);
  const [hoverMs, setHoverMs] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ left: 0, top: 0 });
  const [dragStartPx, setDragStartPx] = useState<number | null>(null);
  const [dragCurrentPx, setDragCurrentPx] = useState<number | null>(null);

  function cssXToMs(cssX: number, rectWidth: number): number {
    if (rectWidth <= 0) return domainStartMs;
    const viewBoxX = (cssX / rectWidth) * LANE_VIEWBOX_WIDTH;
    return xToTimestamp(viewBoxX, domainStartMs, domainEndMs, LANE_PLOT_WIDTH, LANE_PAD_X);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const rect = plotRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cssX = e.clientX - rect.left;
    setHoverMs(cssXToMs(cssX, rect.width));
    setTooltipPos({
      left: Math.min(Math.max(cssX + 14, 0), rect.width - 260),
      top: Math.max(e.clientY - rect.top - 40, 0),
    });
    if (dragStartPx != null) setDragCurrentPx(cssX);
  }

  function handlePointerLeave() {
    setHoverMs(null);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const rect = plotRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const cssX = e.clientX - rect.left;
    setDragStartPx(cssX);
    setDragCurrentPx(cssX);
  }

  function handlePointerUp() {
    const rect = plotRef.current?.getBoundingClientRect();
    if (dragStartPx != null && dragCurrentPx != null && rect) {
      const { left, right } = normalizeDragRange(dragStartPx, dragCurrentPx);
      if (isDragMeaningful(left, right, MIN_DRAG_PX)) {
        const startMs = cssXToMs(left, rect.width);
        const endMs = cssXToMs(right, rect.width);
        onDragZoom(Math.min(startMs, endMs), Math.max(startMs, endMs));
      }
    }
    setDragStartPx(null);
    setDragCurrentPx(null);
  }

  const ticks = Array.from({ length: TICK_COUNT }, (_, i) => domainStartMs + ((domainEndMs - domainStartMs) * i) / (TICK_COUNT - 1));

  const tooltipRows: TooltipRow[] =
    hoverMs == null
      ? []
      : lanes
          .map((lane): TooltipRow | null => {
            const idx = findNearestPointIndex(lane.points, (p) => Date.parse(p.observed_at), hoverMs);
            if (idx == null) return null;
            const point = lane.points[idx];
            const observedMs = Date.parse(point.observed_at);
            const deltaMin = Math.round((observedMs - hoverMs) / 60_000);
            const deltaText = deltaMin !== 0 ? `${deltaMin > 0 ? "+" : ""}${deltaMin}m from hover` : null;

            let symptomDetail: string | null = null;
            if (isSymptomLane(lane)) {
              const observations = symptomObservationsByKey.get(lane.metric_key) ?? [];
              const symIdx = findNearestPointIndex(observations, (o) => Date.parse(o.observed_at), hoverMs);
              if (symIdx != null) symptomDetail = describeSymptomObservation(observations[symIdx]);
            }

            return {
              key: lane.metric_key,
              label: `${lane.label}`,
              valueText: formatLaneValue(lane, point.value),
              observedAtText: formatAbsoluteFull(observedMs),
              deltaText,
              aggDetail: describeAggregatedPoint(point),
              symptomDetail,
            };
          })
          .filter((row): row is TooltipRow => row !== null);

  const hoverTimeText =
    hoverMs == null ? "" : rangeMode === "anchor_relative" && anchorMs != null ? formatRelativeTime(hoverMs, anchorMs) + " · " + formatAbsoluteFull(hoverMs) : formatAbsoluteFull(hoverMs);

  const dragRectStyle =
    dragStartPx != null && dragCurrentPx != null
      ? (() => {
          const { left, right } = normalizeDragRange(dragStartPx, dragCurrentPx);
          return { left, width: Math.max(right - left, 0) };
        })()
      : null;

  return (
    <div className="se-lane-stack">
      <div
        ref={plotRef}
        className="se-lane-stack-plot"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {lanes.map((lane) => (
          <SignalLaneChart
            key={lane.metric_key}
            lane={lane}
            domainStartMs={domainStartMs}
            domainEndMs={domainEndMs}
            hoverMs={hoverMs}
            symptomObservations={isSymptomLane(lane) ? symptomObservationsByKey.get(lane.metric_key) ?? [] : []}
            elevatedPeriods={isSymptomLane(lane) ? elevatedPeriodsByKey.get(lane.metric_key) ?? [] : []}
            anchorObservedAtMs={anchorSymptomKey === lane.metric_key ? anchorMs : null}
            onAnchorRequest={isSymptomLane(lane) ? onAnchorRequest : undefined}
            onRemove={() => onRemoveLane(lane.metric_key)}
          />
        ))}

        {rangeMode === "anchor_relative" && anchorMs != null && anchorMs >= domainStartMs && anchorMs <= domainEndMs && (
          <div
            className="se-anchor-line"
            style={{ left: `${((anchorMs - domainStartMs) / Math.max(domainEndMs - domainStartMs, 1)) * 100}%` }}
            aria-hidden="true"
          />
        )}

        {dragRectStyle && <div className="se-drag-rect" style={dragRectStyle} />}

        {tooltipRows.length > 0 && <SharedSignalTooltip hoverTimeText={hoverTimeText} rows={tooltipRows} left={tooltipPos.left} top={tooltipPos.top} />}
      </div>

      <div className="se-shared-axis" aria-hidden="true">
        {ticks.map((tickMs, i) => (
          <span
            key={i}
            className="se-shared-axis-tick"
            style={{ left: `${(i / (TICK_COUNT - 1)) * 100}%` }}
          >
            {rangeMode === "anchor_relative" && anchorMs != null ? formatRelativeTime(tickMs, anchorMs) : formatAbsoluteTick(tickMs, domainEndMs - domainStartMs)}
          </span>
        ))}
      </div>
    </div>
  );
}
