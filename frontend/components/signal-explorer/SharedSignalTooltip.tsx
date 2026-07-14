"use client";

export interface TooltipRow {
  key: string;
  label: string;
  valueText: string;
  observedAtText: string;
  deltaText: string | null;
  aggDetail: string | null;
  symptomDetail: string | null;
}

interface SharedSignalTooltipProps {
  hoverTimeText: string;
  rows: TooltipRow[];
  left: number;
  top: number;
}

/** One consolidated tooltip for every visible lane at the current
 * hover timestamp, positioned by the caller (SignalLaneStack) which
 * already clamps left/top to the container bounds. Each row shows the
 * *actual* observed/bucket timestamp for that lane, which may differ
 * slightly from the hover timestamp itself — this is deliberate
 * (see chartMath.findNearestPointIndex): it never implies values from
 * different lanes/timestamps were simultaneously observed. */
export function SharedSignalTooltip({ hoverTimeText, rows, left, top }: SharedSignalTooltipProps) {
  if (rows.length === 0) return null;
  return (
    <div className="graph-hover-tooltip se-tooltip visible" style={{ left, top }} role="status" aria-live="polite">
      <div className="graph-hover-title">{hoverTimeText}</div>
      {rows.map((row) => (
        <div key={row.key} className="se-tooltip-row">
          <div className="graph-hover-row">
            <span>{row.label}</span>
            <strong>{row.valueText}</strong>
          </div>
          <div className="se-tooltip-subline">
            {row.observedAtText}
            {row.deltaText ? ` · ${row.deltaText}` : ""}
          </div>
          {row.aggDetail && <div className="se-tooltip-subline">{row.aggDetail}</div>}
          {row.symptomDetail && <div className="se-tooltip-subline se-tooltip-symptom">{row.symptomDetail}</div>}
        </div>
      ))}
    </div>
  );
}
