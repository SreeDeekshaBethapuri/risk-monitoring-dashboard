"use client";

import type { ElevatedSymptomPeriod } from "@/types/dashboard";
import { timestampToX } from "./chartMath";
import { LANE_PAD_X, LANE_PLOT_WIDTH } from "./constants";

interface ElevatedSymptomPeriodLayerProps {
  periods: ElevatedSymptomPeriod[];
  domainStartMs: number;
  domainEndMs: number;
  height: number;
}

function summarize(period: ElevatedSymptomPeriod): string {
  const first = new Date(period.first_elevated_at).toLocaleString();
  const last = new Date(period.last_elevated_at).toLocaleString();
  return (
    `Elevated symptom period — ${period.label}. Threshold ${period.threshold}. ` +
    `Peak score ${period.peak_score} at ${new Date(period.peak_at).toLocaleString()}. ` +
    `${period.reading_count} elevated reading${period.reading_count === 1 ? "" : "s"}, ${first} to ${last}` +
    `${period.is_open_at_range_end ? " (still elevated at the end of the selected range)" : ""}. ` +
    "Grouped from recorded symptom scores using the selected threshold and reporting-gap rule."
  );
}

/** Subtle background shading behind a symptom lane's line/markers —
 * rendered first (bottom layer) so it never obscures the actual
 * readings above it. Uses first_elevated_at -> display_end_at per the
 * backend's explicit visualization-only boundary (see
 * backend/app/services/symptom_episodes.py); the accessible label
 * below always surfaces last_elevated_at as the real observed
 * boundary, never conflating the two. */
export function ElevatedSymptomPeriodLayer({ periods, domainStartMs, domainEndMs, height }: ElevatedSymptomPeriodLayerProps) {
  return (
    <g className="se-elevated-periods">
      {periods.map((period) => {
        const x1 = timestampToX(Date.parse(period.first_elevated_at), domainStartMs, domainEndMs, LANE_PLOT_WIDTH, LANE_PAD_X);
        const x2 = timestampToX(Date.parse(period.display_end_at), domainStartMs, domainEndMs, LANE_PLOT_WIDTH, LANE_PAD_X);
        const left = Math.min(x1, x2);
        const width = Math.max(Math.abs(x2 - x1), 2);
        return (
          <rect
            key={`${period.symptom_key}-${period.first_elevated_at}`}
            x={left}
            y={0}
            width={width}
            height={height}
            className={`se-elevated-band${period.is_open_at_range_end ? " open" : ""}`}
            role="img"
            aria-label={summarize(period)}
          >
            <title>{summarize(period)}</title>
          </rect>
        );
      })}
    </g>
  );
}
