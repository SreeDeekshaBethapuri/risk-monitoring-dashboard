"use client";

import type { PatientDetailWindowKey, SourceFilter } from "@/types/dashboard";

const WINDOW_OPTIONS: { value: PatientDetailWindowKey; label: string }[] = [
  { value: "24h", label: "24h" },
  { value: "48h", label: "48h" },
  { value: "72h", label: "72h" },
  { value: "7d", label: "7d" },
  { value: "14d", label: "14d" },
  { value: "all", label: "All" },
];

const SOURCE_OPTIONS: { value: SourceFilter; label: string }[] = [
  { value: "all", label: "All sources" },
  { value: "vitalstream", label: "VitalStream" },
  { value: "fitbit", label: "Fitbit" },
  { value: "symptoms", label: "Symptoms" },
];

interface PatientDetailControlBarProps {
  windowKey: PatientDetailWindowKey;
  onWindowKeyChange: (value: PatientDetailWindowKey) => void;
  source: SourceFilter;
  onSourceChange: (value: SourceFilter) => void;
  windowLabel: string | null;
}

export function PatientDetailControlBar({
  windowKey,
  onWindowKeyChange,
  source,
  onSourceChange,
  windowLabel,
}: PatientDetailControlBarProps) {
  return (
    <div className="control-bar">
      <div className="cb-section">
        <span className="cb-label">Source</span>
        <div className="time-pills">
          {SOURCE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`time-pill${source === opt.value ? " active" : ""}`}
              onClick={() => onSourceChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <div className="cb-divider" />
      <div className="cb-section">
        <span className="cb-label">Window</span>
        <div className="time-pills">
          {WINDOW_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`time-pill${windowKey === opt.value ? " active" : ""}`}
              onClick={() => onWindowKeyChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      {windowLabel && (
        <div className="cb-section" style={{ marginLeft: "auto" }}>
          <span className="cb-label">Graphs show: {windowLabel}</span>
        </div>
      )}
    </div>
  );
}
