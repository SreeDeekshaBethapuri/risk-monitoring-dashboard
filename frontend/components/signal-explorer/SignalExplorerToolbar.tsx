"use client";

import { useState } from "react";

import type { SignalExplorerAggregation, SignalExplorerRangeMode } from "@/types/dashboard";

const AGGREGATION_OPTIONS: { value: SignalExplorerAggregation; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "raw", label: "Raw" },
  { value: "5m", label: "5 minutes" },
  { value: "20m", label: "20 minutes" },
  { value: "hourly", label: "Hourly" },
  { value: "daily", label: "Daily" },
];

const MODE_LABEL: Record<SignalExplorerRangeMode, string> = {
  window: "Window",
  absolute: "Custom range",
  anchor_relative: "Anchor",
};

interface SignalExplorerToolbarProps {
  rangeMode: SignalExplorerRangeMode;
  rangeDescription: string;
  aggregation: SignalExplorerAggregation;
  onAggregationChange: (value: SignalExplorerAggregation) => void;
  resolutionUsed: string | null;
  warnings: string[];
  canGoBack: boolean;
  onBack: () => void;
  showResetToWindow: boolean;
  onResetToWindow: () => void;
  customRangeOpen: boolean;
  onToggleCustomRange: () => void;
  customRangeStart: string;
  customRangeEnd: string;
  onCustomRangeStartChange: (value: string) => void;
  onCustomRangeEndChange: (value: string) => void;
  onApplyCustomRange: () => void;
  customRangeError: string | null;
  anchorActive: boolean;
  /** Current committed values (from rangeState) — used only to
   * initialize this component's local pending-edit state. Pass a
   * `key` on <SignalExplorerToolbar> that changes when the anchor
   * itself changes (see SignalExplorer.tsx) so that local state
   * re-initializes from these on a genuinely new anchor, without
   * needing an effect to sync it. */
  initialPreHours: number;
  initialPostHours: number;
  onApplyAnchorHours: (preHours: number, postHours: number) => void;
}

/** Compact controls bar above the lane stack: mode + resolved-range
 * indicator, aggregation selector (with the resolved "Auto → X"
 * readout), custom-range entry, anchor pre/post-hour controls, and
 * back/reset. Kept as one component (not split further) since these
 * all genuinely share one "what range/resolution am I looking at, and
 * how do I change it" responsibility. */
export function SignalExplorerToolbar({
  rangeMode,
  rangeDescription,
  aggregation,
  onAggregationChange,
  resolutionUsed,
  warnings,
  canGoBack,
  onBack,
  showResetToWindow,
  onResetToWindow,
  customRangeOpen,
  onToggleCustomRange,
  customRangeStart,
  customRangeEnd,
  onCustomRangeStartChange,
  onCustomRangeEndChange,
  onApplyCustomRange,
  customRangeError,
  anchorActive,
  initialPreHours,
  initialPostHours,
  onApplyAnchorHours,
}: SignalExplorerToolbarProps) {
  const [preHours, setPreHours] = useState(initialPreHours);
  const [postHours, setPostHours] = useState(initialPostHours);
  const [anchorHoursError, setAnchorHoursError] = useState<string | null>(null);

  function handleApply() {
    if (preHours <= 0) {
      setAnchorHoursError("Hours before must be greater than 0.");
      return;
    }
    if (postHours < 0) {
      setAnchorHoursError("Hours after cannot be negative.");
      return;
    }
    setAnchorHoursError(null);
    onApplyAnchorHours(preHours, postHours);
  }

  return (
    <div className="se-toolbar">
      <div className="se-toolbar-row">
        <span className="se-mode-badge">{MODE_LABEL[rangeMode]}</span>
        <span className="se-range-description">{rangeDescription}</span>

        <div className="se-toolbar-spacer" />

        {canGoBack && (
          <button type="button" className="pill" onClick={onBack}>
            ← Back
          </button>
        )}
        {showResetToWindow && (
          <button type="button" className="pill" onClick={onResetToWindow}>
            Reset to window
          </button>
        )}
        <button type="button" className={`pill${customRangeOpen ? " active" : ""}`} onClick={onToggleCustomRange}>
          Custom range
        </button>
      </div>

      <div className="se-toolbar-row">
        <label className="cb-section" htmlFor="se-aggregation">
          <span className="cb-label">Aggregation</span>
          <select
            id="se-aggregation"
            className="se-select"
            value={aggregation}
            onChange={(e) => onAggregationChange(e.target.value as SignalExplorerAggregation)}
          >
            {AGGREGATION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        {resolutionUsed && (
          <span className="se-resolution-readout">
            {aggregation === "auto" ? `Auto → ${resolutionUsed}` : `Resolution: ${resolutionUsed}`}
          </span>
        )}
      </div>

      {customRangeOpen && (
        <div className="se-custom-range-form">
          <label className="se-inline-field">
            <span>Start</span>
            <input
              type="datetime-local"
              value={customRangeStart}
              onChange={(e) => onCustomRangeStartChange(e.target.value)}
            />
          </label>
          <label className="se-inline-field">
            <span>End</span>
            <input type="datetime-local" value={customRangeEnd} onChange={(e) => onCustomRangeEndChange(e.target.value)} />
          </label>
          <button type="button" className="pill active" onClick={onApplyCustomRange}>
            Apply
          </button>
          {customRangeError && (
            <div className="se-field-error" role="alert">
              {customRangeError}
            </div>
          )}
        </div>
      )}

      {anchorActive && (
        <div className="se-anchor-controls">
          <label className="se-inline-field">
            <span>Hours before</span>
            <input
              type="number"
              min={1}
              step={1}
              value={preHours}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (Number.isFinite(next)) setPreHours(next);
              }}
            />
          </label>
          <label className="se-inline-field">
            <span>Hours after</span>
            <input
              type="number"
              min={0}
              step={1}
              value={postHours}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (Number.isFinite(next)) setPostHours(next);
              }}
            />
          </label>
          <button type="button" className="pill active" onClick={handleApply}>
            Apply
          </button>
          {anchorHoursError && (
            <div className="se-field-error" role="alert">
              {anchorHoursError}
            </div>
          )}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="se-warnings" role="status">
          {warnings.map((w, i) => (
            <div key={i} className="se-warning-row">
              {w}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
