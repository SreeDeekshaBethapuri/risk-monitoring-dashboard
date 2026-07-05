const RISK_LEGEND: { level: string; label: string }[] = [
  { level: "critical", label: "Critical" },
  { level: "high", label: "High" },
  { level: "mild", label: "Mild" },
  { level: "low", label: "Low" },
  { level: "stable", label: "Stable" },
];

export function DashboardLegend() {
  return (
    <div className="legend-wrap">
      <div className="legend-row">
        <span className="legend-item">▲ Increasing</span>
        <span className="legend-item">▼ Decreasing</span>
        <span className="legend-item">■ Stable</span>
        {RISK_LEGEND.map((item) => (
          <span className="legend-item" key={item.level}>
            <span
              className="legend-color"
              style={{ background: `var(--rmd-${item.level})` }}
            />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}
