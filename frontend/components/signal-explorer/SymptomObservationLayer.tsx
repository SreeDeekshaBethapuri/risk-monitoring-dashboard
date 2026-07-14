"use client";

import type { SymptomObservation } from "@/types/dashboard";
import { timestampToX, valueToY } from "./chartMath";
import { LANE_PAD_X, LANE_PAD_Y, LANE_PLOT_WIDTH, LANE_VIEWBOX_HEIGHT, SYMPTOM_FIXED_DOMAIN } from "./constants";

interface SymptomObservationLayerProps {
  observations: SymptomObservation[];
  domainStartMs: number;
  domainEndMs: number;
  /** The currently-active anchor, if this lane's symptom is the
   * anchored one — used to give the exact anchored reading a distinct
   * outline (shape + outline, not color alone). */
  anchorObservedAtMs: number | null;
  onAnchorRequest?: (observation: SymptomObservation) => void;
}

/** Discrete markers for every individual symptom reading in range —
 * rendered on top of the lane's trend line, never hidden by the
 * elevated-period shading below it. Below-threshold and elevated
 * readings are distinguished by shape AND color (not color alone);
 * the anchored reading (if any) gets an additional outline. Each
 * marker is independently keyboard-focusable and actionable so
 * "view signals around this observation" doesn't require a pointer. */
export function SymptomObservationLayer({
  observations,
  domainStartMs,
  domainEndMs,
  anchorObservedAtMs,
  onAnchorRequest,
}: SymptomObservationLayerProps) {
  return (
    <g className="se-symptom-observations">
      {observations.map((obs) => {
        const timeMs = Date.parse(obs.observed_at);
        const x = timestampToX(timeMs, domainStartMs, domainEndMs, LANE_PLOT_WIDTH, LANE_PAD_X);
        const y = valueToY(obs.score, SYMPTOM_FIXED_DOMAIN.min, SYMPTOM_FIXED_DOMAIN.max, LANE_VIEWBOX_HEIGHT, LANE_PAD_Y);
        const isAnchored = anchorObservedAtMs != null && Math.abs(timeMs - anchorObservedAtMs) < 60_000;
        const label = `${obs.label}: ${obs.score} of ${obs.scale_max}${obs.elevated ? ", elevated" : ""}${
          isAnchored ? ", selected anchor" : ""
        } at ${new Date(obs.observed_at).toLocaleString()}${onAnchorRequest ? ". Press Enter to view signals around this observation." : ""}`;
        const interactive = Boolean(onAnchorRequest);

        return (
          <g
            key={obs.observed_at}
            className={`se-symptom-marker${obs.elevated ? " elevated" : ""}${isAnchored ? " anchored" : ""}`}
            role={interactive ? "button" : undefined}
            tabIndex={interactive ? 0 : undefined}
            aria-label={label}
            onPointerDown={interactive ? (e) => e.stopPropagation() : undefined}
            onClick={interactive ? () => onAnchorRequest?.(obs) : undefined}
            onKeyDown={
              interactive
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onAnchorRequest?.(obs);
                    }
                  }
                : undefined
            }
          >
            {isAnchored && <circle cx={x} cy={y} r={9} className="se-anchor-ring" fill="none" />}
            {obs.elevated ? (
              <polygon
                points={`${x},${y - 5} ${x + 5},${y} ${x},${y + 5} ${x - 5},${y}`}
                className="se-marker-elevated"
              />
            ) : (
              <circle cx={x} cy={y} r={3} className="se-marker-normal" />
            )}
          </g>
        );
      })}
    </g>
  );
}
