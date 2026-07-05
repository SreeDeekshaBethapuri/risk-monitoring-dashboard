"use client";

import type { SortKey, SourceFilter, WindowKey } from "@/types/dashboard";

const WINDOW_OPTIONS: { value: WindowKey; label: string }[] = [
  { value: "6h", label: "6h" },
  { value: "12h", label: "12h" },
  { value: "24h", label: "24h" },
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

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "risk", label: "By risk" },
  { value: "name", label: "By name" },
  { value: "id", label: "By ID" },
  { value: "updated", label: "By updated" },
];

interface DashboardControlBarProps {
  windowKey: WindowKey;
  onWindowKeyChange: (value: WindowKey) => void;
  source: SourceFilter;
  onSourceChange: (value: SourceFilter) => void;
  sort: SortKey;
  onSortChange: (value: SortKey) => void;
}

export function DashboardControlBar({
  windowKey,
  onWindowKeyChange,
  source,
  onSourceChange,
  sort,
  onSortChange,
}: DashboardControlBarProps) {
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
      <div className="cb-section" style={{ marginLeft: "auto" }}>
        <span className="cb-label">Sort</span>
        <select
          className="cb-sort"
          value={sort}
          onChange={(e) => onSortChange(e.target.value as SortKey)}
        >
          {SORT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
