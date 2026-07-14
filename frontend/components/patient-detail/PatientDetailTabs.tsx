"use client";

export type DetailTab = "overview" | "signals" | "symptoms" | "comments";

const TABS: { value: DetailTab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "symptoms", label: "Symptoms" },
  { value: "signals", label: "Signals" },
  { value: "comments", label: "Comments" },
];

interface PatientDetailTabsProps {
  active: DetailTab;
  onChange: (tab: DetailTab) => void;
}

export function PatientDetailTabs({ active, onChange }: PatientDetailTabsProps) {
  return (
    <div className="detail-tabs">
      {TABS.map((tab) => (
        <button
          key={tab.value}
          type="button"
          className={`detail-tab-btn${active === tab.value ? " active" : ""}`}
          onClick={() => onChange(tab.value)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
