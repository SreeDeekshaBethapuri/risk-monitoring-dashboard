import type { SymptomSummaryItem } from "@/types/dashboard";

function currentLabelClass(label: string | null): string {
  if (!label) return "low_none";
  const lower = label.toLowerCase();
  if (lower === "severe") return "severe";
  if (lower === "present" || lower === "moderate" || lower === "mild") return "present";
  return "low_none";
}

interface SymptomBurdenCardProps {
  symptoms: SymptomSummaryItem[];
}

export function SymptomBurdenCard({ symptoms }: SymptomBurdenCardProps) {
  return (
    <div className="symptom-unified-card">
      <div className="symptom-unified-header">
        <div>
          <div className="symptom-unified-title">Symptoms &amp; behavior burden</div>
          <div className="symptom-unified-sub">Counts update with the selected time window.</div>
        </div>
        <div style={{ fontSize: 11, fontWeight: 600, color: "var(--rmd-text2)" }}>
          {symptoms.length} tracked
        </div>
      </div>

      {symptoms.length === 0 ? (
        <div className="rmc-empty">No symptom data reported for this window.</div>
      ) : (
        <div className="symptom-unified-wrap">
          {symptoms.map((s) => (
            <div className="symptom-item-card" key={s.name}>
              {s.category && <div className="symptom-item-category">{s.category}</div>}
              <div className="symptom-item-name">{s.name}</div>
              <div className={`symptom-item-current ${currentLabelClass(s.current_label)}`}>
                {s.current_label ?? "No data"}
              </div>
              <div className="symptom-item-counts">
                <span>Severe: {s.severe_count}</span>
                <span>Present: {s.present_count}</span>
                <span>Low/none: {s.low_none_count}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="symptom-unified-legend">
        <span><span className="legend-chip-mini" style={{ background: "#fff1f2", borderColor: "#fecdd3" }} />Severe</span>
        <span><span className="legend-chip-mini" style={{ background: "#fff7ed", borderColor: "#fed7aa" }} />Present</span>
        <span><span className="legend-chip-mini" style={{ background: "#f0fdf4", borderColor: "#bbf7d0" }} />Low / none</span>
      </div>
    </div>
  );
}
