"use client";

import type { PopupMode, Role, RiskFilter } from "@/types/dashboard";

const RISK_OPTIONS: { value: RiskFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "mild", label: "Mild" },
  { value: "low", label: "Low" },
  { value: "stable", label: "Stable" },
];

interface DashboardTopbarProps {
  patientCount: number;
  risk: RiskFilter;
  onRiskChange: (value: RiskFilter) => void;
  search: string;
  onSearchChange: (value: string) => void;
  role: Role;
  onRoleChange: (value: Role) => void;
  popupMode: PopupMode;
  onPopupModeChange: (value: PopupMode) => void;
}

export function DashboardTopbar({
  patientCount,
  risk,
  onRiskChange,
  search,
  onSearchChange,
  role,
  onRoleChange,
  popupMode,
  onPopupModeChange,
}: DashboardTopbarProps) {
  return (
    <div className="topbar">
      <div className="topbar-left">
        <span className="topbar-title">Clinical Risk Monitoring</span>
        <span className="patient-count-badge">
          {patientCount} patient{patientCount !== 1 ? "s" : ""}
        </span>
        <div className="filter-group">
          <span className="filter-label">Filter</span>
          {RISK_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`pill${risk === opt.value ? " active" : ""}`}
              onClick={() => onRiskChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <div className="topbar-right">
        <div className="search-wrap">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#94a3b8"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            placeholder="Search by name or ID"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
        <div className="interaction-toggle-wrap">
          <span className="ib-label">Popup on</span>
          <div className="ib-toggle">
            <button
              type="button"
              className={`ib-btn${popupMode === "hover" ? " active" : ""}`}
              onClick={() => onPopupModeChange("hover")}
            >
              Hover
            </button>
            <button
              type="button"
              className={`ib-btn${popupMode === "click" ? " active" : ""}`}
              onClick={() => onPopupModeChange("click")}
            >
              Click
            </button>
          </div>
        </div>
        <div className="filter-group">
          <span className="filter-label">Role (dev)</span>
          <button
            type="button"
            className={`pill${role === "clinician" ? " active" : ""}`}
            onClick={() => onRoleChange("clinician")}
          >
            Clinician
          </button>
          <button
            type="button"
            className={`pill${role === "research_ops" ? " active" : ""}`}
            onClick={() => onRoleChange("research_ops")}
          >
            Research Ops
          </button>
        </div>
      </div>
    </div>
  );
}
