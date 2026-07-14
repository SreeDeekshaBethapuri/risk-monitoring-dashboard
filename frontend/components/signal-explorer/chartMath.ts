/** Pure chart math for the Signal Explorer's stacked lanes. Every
 * function here is a plain, side-effect-free transform — no React, no
 * DOM — so lane geometry, hover lookups, and drag-zoom math can be
 * reasoned about (and unit tested) independently of rendering.
 *
 * Deliberately not shared with the dashboard's other hand-rolled
 * charts (Sparkline, RiskTimelineGraph, the old SignalChart) — those
 * are untouched by this feature; this module exists only for the new
 * explorer's stacked-lane layout, which needs real-timestamp x
 * mapping (not array-index mapping like the old charts use).
 */

export interface YDomain {
  min: number;
  max: number;
}

/** Maps a timestamp (epoch ms) to an x pixel position within
 * [padX, padX + plotWidth], given a shared time domain. Domain
 * collapse (start === end) falls back to the horizontal center. */
export function timestampToX(
  timestampMs: number,
  domainStartMs: number,
  domainEndMs: number,
  plotWidth: number,
  padX = 0
): number {
  const span = domainEndMs - domainStartMs;
  if (span <= 0) return padX + plotWidth / 2;
  const frac = (timestampMs - domainStartMs) / span;
  return padX + frac * plotWidth;
}

/** Inverse of timestampToX — converts an x pixel position back to a
 * timestamp (epoch ms) for drag-to-zoom range selection. */
export function xToTimestamp(
  x: number,
  domainStartMs: number,
  domainEndMs: number,
  plotWidth: number,
  padX = 0
): number {
  const span = domainEndMs - domainStartMs;
  if (plotWidth <= 0) return domainStartMs;
  const frac = (x - padX) / plotWidth;
  return domainStartMs + frac * span;
}

/** Derives a padded y-domain from actual values (and, for aggregated
 * points, their min/max envelope) — NOT used for fixed-domain lanes
 * (symptom 1-5, behavioral 0-1), which pass an explicit domain
 * straight to valueToY instead. Handles the constant-value case
 * (min === max) by inventing a small span so the series still renders
 * as a visible flat line rather than collapsing to a point. */
export function computeYDomain(values: number[], padFraction = 0.12): YDomain {
  if (values.length === 0) return { min: 0, max: 1 };
  let rawMin = values[0];
  let rawMax = values[0];
  for (const v of values) {
    if (v < rawMin) rawMin = v;
    if (v > rawMax) rawMax = v;
  }
  if (rawMin === rawMax) {
    const pad = Math.abs(rawMin) > 0 ? Math.abs(rawMin) * 0.1 : 1;
    return { min: rawMin - pad, max: rawMax + pad };
  }
  const span = rawMax - rawMin;
  const pad = span * padFraction;
  return { min: rawMin - pad, max: rawMax + pad };
}

/** Maps a value within [domainMin, domainMax] to a y pixel position
 * within a plotHeight-tall area, inset by padY top/bottom so points at
 * the domain's exact edges (e.g. a symptom score of 5 on a fixed 1-5
 * domain) aren't clipped by the SVG boundary. */
export function valueToY(value: number, domainMin: number, domainMax: number, plotHeight: number, padY = 10): number {
  const range = domainMax - domainMin || 1;
  const usable = Math.max(plotHeight - padY * 2, 1);
  const frac = (value - domainMin) / range;
  return plotHeight - padY - frac * usable;
}

/** Finds the index of the point whose timestamp is closest to
 * targetMs. Returns null for an empty array. Linear scan — point
 * counts here are bounded by the backend's MAX_RAW_POINTS_PER_SERIES
 * (5,000) and auto-resolution's ~900-point target, so this is cheap
 * enough without a binary search. */
export function findNearestPointIndex<T>(points: T[], getTimeMs: (point: T) => number, targetMs: number): number | null {
  if (points.length === 0) return null;
  let nearestIndex = 0;
  let nearestDist = Math.abs(getTimeMs(points[0]) - targetMs);
  for (let i = 1; i < points.length; i++) {
    const dist = Math.abs(getTimeMs(points[i]) - targetMs);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearestIndex = i;
    }
  }
  return nearestIndex;
}

const MINUS = "−";

/** Anchor-relative tick/label formatting: "T=0" at the anchor, "T+6h"
 * / "T−12h" style offsets otherwise (using a true minus glyph, not
 * a hyphen, per the anchor-mode UI spec). */
export function formatRelativeTime(timestampMs: number, anchorMs: number): string {
  const deltaMs = timestampMs - anchorMs;
  if (Math.abs(deltaMs) < 60_000) return "T=0";
  const hours = deltaMs / 3_600_000;
  const sign = hours > 0 ? "+" : MINUS;
  const absHours = Math.abs(hours);
  const magnitude = absHours >= 1 ? `${Math.round(absHours)}h` : `${Math.max(1, Math.round(absHours * 60))}m`;
  return `T${sign}${magnitude}`;
}

/** Absolute tick/label formatting, adapting granularity to the visible
 * span so ticks stay readable whether the lane stack shows 6 hours or
 * 90 days. */
export function formatAbsoluteTick(timestampMs: number, spanMs: number): string {
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return "";
  const oneHour = 3_600_000;
  const oneDay = 86_400_000;
  if (spanMs <= 3 * oneDay) {
    return date.toLocaleString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  if (spanMs <= 45 * oneDay) {
    return date.toLocaleString(undefined, { month: "short", day: "numeric" });
  }
  if (spanMs <= oneHour) {
    return date.toLocaleString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  return date.toLocaleString(undefined, { month: "short", year: "numeric" });
}

/** Full absolute timestamp for tooltips (always shows date + time,
 * regardless of the visible span). */
export function formatAbsoluteFull(timestampMs: number): string {
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** Normalizes two arbitrary-order x pixel positions (as produced by a
 * pointerdown -> pointermove drag) into a left < right pair. */
export function normalizeDragRange(x1: number, x2: number): { left: number; right: number } {
  return x1 <= x2 ? { left: x1, right: x2 } : { left: x2, right: x1 };
}

/** True when a normalized [left, right] drag span is wide enough to be
 * treated as an intentional zoom-drag rather than an accidental
 * click/tap (see constants.MIN_DRAG_PX). Pulled out as its own pure
 * function purely so it's independently testable — SignalLaneStack
 * calls this instead of inlining the comparison. */
export function isDragMeaningful(left: number, right: number, minPx: number): boolean {
  return right - left >= minPx;
}

/** Splits a time-ordered point array into segments wherever the gap to
 * the previous point exceeds gapThresholdMs, so callers can render one
 * polyline per segment instead of drawing a misleading straight line
 * across a real data gap. */
export function splitIntoSegments<T>(points: T[], getTimeMs: (point: T) => number, gapThresholdMs: number): T[][] {
  if (points.length === 0) return [];
  const segments: T[][] = [[points[0]]];
  for (let i = 1; i < points.length; i++) {
    const gap = getTimeMs(points[i]) - getTimeMs(points[i - 1]);
    if (gapThresholdMs > 0 && gap > gapThresholdMs) {
      segments.push([points[i]]);
    } else {
      segments[segments.length - 1].push(points[i]);
    }
  }
  return segments;
}

/** Median gap between consecutive points — the basis for a
 * per-lane gap-detection threshold (see splitIntoSegments). Returns 0
 * for fewer than 2 points (caller should treat that as "don't split"). */
export function medianGapMs<T>(points: T[], getTimeMs: (point: T) => number): number {
  if (points.length < 2) return 0;
  const gaps: number[] = [];
  for (let i = 1; i < points.length; i++) gaps.push(getTimeMs(points[i]) - getTimeMs(points[i - 1]));
  gaps.sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  return gaps.length % 2 === 0 ? (gaps[mid - 1] + gaps[mid]) / 2 : gaps[mid];
}

/** Builds an SVG polygon `points` attribute value for a min/max
 * aggregation envelope band from pre-computed screen-space
 * coordinates (forward along the min edge, backward along the max
 * edge, closing the loop). */
export function buildEnvelopePathPoints(segment: { x: number; yMin: number; yMax: number }[]): string {
  if (segment.length === 0) return "";
  const top = segment.map((p) => `${p.x},${p.yMin}`);
  const bottom = segment
    .slice()
    .reverse()
    .map((p) => `${p.x},${p.yMax}`);
  return [...top, ...bottom].join(" ");
}
