import type { SignalExplorerLane, SignalPoint, SourceFilter, SymptomObservation } from "@/types/dashboard";

/** Small formatting helpers shared between SignalLaneChart (per-lane
 * header/axis) and SignalLaneStack (consolidated hover tooltip) so
 * both agree on how a lane's group drives its value formatting. */

/** Maps the page's one global source control (PatientDetailControlBar)
 * to the set of SIGNAL_META groups it should make visible in the
 * selector. Returning null means "no filtering" (show every group) —
 * this is a display filter only, never touched by request-building or
 * selection state. See SignalExplorer.tsx. */
export function groupsForSourceFilter(source: SourceFilter): Set<string> | null {
  switch (source) {
    case "vitalstream":
      return new Set(["Core vitals", "Advanced hemodynamics"]);
    case "fitbit":
      return new Set(["Fitbit"]);
    case "symptoms":
      return new Set(["Symptoms", "Behavioral"]);
    case "all":
    default:
      return null;
  }
}

export function isBehavioralLane(lane: Pick<SignalExplorerLane, "group">): boolean {
  return lane.group === "Behavioral";
}

export function isSymptomLane(lane: Pick<SignalExplorerLane, "group">): boolean {
  return lane.group === "Symptoms";
}

export function formatLaneValue(lane: Pick<SignalExplorerLane, "group" | "unit">, value: number | null): string {
  if (value == null) return "—";
  if (isBehavioralLane(lane)) return value >= 0.5 ? "Yes (1)" : "No (0)";
  const rounded = Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 100) / 100;
  return `${rounded}${lane.unit ? ` ${lane.unit}` : ""}`;
}

export function describeAggregatedPoint(point: SignalPoint): string | null {
  if (point.min == null || point.max == null) return null;
  const avg = Math.round(point.value * 100) / 100;
  const min = Math.round(point.min * 100) / 100;
  const max = Math.round(point.max * 100) / 100;
  return `avg ${avg} · min ${min} · max ${max}${point.count != null ? ` · n=${point.count}` : ""}`;
}

export function describeSymptomObservation(obs: SymptomObservation): string {
  return `Score ${obs.score} of ${obs.scale_max}${obs.elevated ? " — elevated" : ""}`;
}
