"use client";

import type { AvailableSignal } from "@/types/dashboard";

interface SignalExplorerSelectorProps {
  availableMetrics: AvailableSignal[];
  selectedKeys: string[];
  onToggle: (metricKey: string) => void;
  onClear: () => void;
  limitMessage: string | null;
  maxLanes: number;
  search: string;
  onSearchChange: (value: string) => void;
  /** Derived from the page's one global source control
   * (groupsForSourceFilter in format.ts) — null means "all groups
   * visible." Display filter only; never touches selection. */
  visibleGroups: Set<string> | null;
  symptomThreshold: number;
  onSymptomThresholdChange: (value: number) => void;
  symptomGapHours: number;
  onSymptomGapHoursChange: (value: number) => void;
}

// Group order comes straight from the backend's available_metrics
// array order (SIGNAL_META's declaration order: Core vitals ->
// Advanced hemodynamics -> Fitbit -> Symptoms -> Behavioral) — this
// is the one source of truth for labels/units/grouping; nothing here
// hardcodes a second copy of that vocabulary.
function orderedGroups(metrics: AvailableSignal[]): string[] {
  const seen = new Set<string>();
  const groups: string[] = [];
  for (const m of metrics) {
    if (!seen.has(m.group)) {
      seen.add(m.group);
      groups.push(m.group);
    }
  }
  return groups;
}

export function SignalExplorerSelector({
  availableMetrics,
  selectedKeys,
  onToggle,
  onClear,
  limitMessage,
  maxLanes,
  search,
  onSearchChange,
  visibleGroups,
  symptomThreshold,
  onSymptomThresholdChange,
  symptomGapHours,
  onSymptomGapHoursChange,
}: SignalExplorerSelectorProps) {
  const query = search.trim().toLowerCase();
  const selectedSet = new Set(selectedKeys);
  const metaByKey = new Map(availableMetrics.map((m) => [m.metric_key, m]));

  const matchesSearch = (m: AvailableSignal) =>
    query.length === 0 || m.label.toLowerCase().includes(query) || m.metric_key.toLowerCase().includes(query);

  // Selected signals section: every currently-selected metric,
  // regardless of the global source filter or search — this is what
  // keeps an already-selected Heart Rate reachable (and removable)
  // while the global source is set to Symptoms. Order follows
  // selectedKeys (selection order), not the group's declared order.
  const selectedMetrics = selectedKeys.map((key) => metaByKey.get(key)).filter((m): m is AvailableSignal => m != null);

  const groups = orderedGroups(availableMetrics).filter((g) => visibleGroups === null || visibleGroups.has(g));
  const groupSections = groups
    .map((group) => ({ group, metrics: availableMetrics.filter((m) => m.group === group && matchesSearch(m)) }))
    .filter((section) => section.metrics.length > 0);

  // The threshold/reporting-gap controls affect elevated-period
  // computation for every selected symptom signal, not just ones
  // currently visible under the active source filter — so they stay
  // reachable whenever the Symptoms group is visible OR a symptom is
  // already selected, rather than disappearing the moment the global
  // source filter is switched away from Symptoms/All.
  const showSymptomControls =
    groupSections.some((s) => s.group === "Symptoms") || selectedMetrics.some((m) => m.group === "Symptoms");

  return (
    <div className="signal-explorer-selector">
      <div className="se-selector-search">
        <label className="se-visually-hidden" htmlFor="signal-explorer-search">
          Search signals
        </label>
        <input
          id="signal-explorer-search"
          type="search"
          className="se-search-input"
          placeholder="Search signals…"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      <div className="cb-label se-selected-count">
        {selectedKeys.length} / {maxLanes} selected
      </div>
      {limitMessage && (
        <div className="signal-limit-message" role="status">
          {limitMessage}
        </div>
      )}

      <div className="signal-metric-list se-metric-list">
        {selectedMetrics.length > 0 && (
          <div className="se-selected-signals">
            <div className="se-selected-signals-title">Selected signals</div>
            {selectedMetrics.map((m) => (
              <div key={m.metric_key} className="se-selected-signal-row">
                <span className="se-selected-signal-name">
                  {m.label} <span className="se-selected-signal-group">({m.group})</span>
                </span>
                <button
                  type="button"
                  className="se-selected-signal-remove"
                  onClick={() => onToggle(m.metric_key)}
                  aria-label={`Remove ${m.label} from the explorer`}
                  title="Remove"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        {showSymptomControls && (
          <div className="se-symptom-controls">
            <label className="se-symptom-control" htmlFor="se-symptom-threshold">
              <span>Elevated threshold</span>
              <input
                id="se-symptom-threshold"
                type="number"
                min={1}
                max={5}
                step={1}
                value={symptomThreshold}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (Number.isFinite(next)) onSymptomThresholdChange(Math.min(5, Math.max(1, Math.round(next))));
                }}
              />
            </label>
            <label className="se-symptom-control" htmlFor="se-symptom-gap">
              <span>Grouping gap (h)</span>
              <input
                id="se-symptom-gap"
                type="number"
                min={1}
                step={1}
                value={symptomGapHours}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (Number.isFinite(next) && next > 0) onSymptomGapHoursChange(next);
                }}
              />
            </label>
          </div>
        )}

        {availableMetrics.length === 0 ? (
          <div className="rmc-empty">Loading signals…</div>
        ) : groupSections.length === 0 ? (
          <div className="rmc-empty">No matching signals in this source.</div>
        ) : (
          groupSections.map(({ group, metrics }) => (
            <div className="signal-metric-group" key={group}>
              <div className="signal-metric-group-title">{group}</div>
              {metrics.map((metric) => {
                const isSelected = selectedSet.has(metric.metric_key);
                return (
                  <label key={metric.metric_key} className={`signal-metric-row${isSelected ? " selected" : ""}`}>
                    <span className="signal-metric-left">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggle(metric.metric_key)}
                        aria-label={`${metric.label} (${metric.group})${metric.unit ? `, unit ${metric.unit}` : ""}`}
                      />
                      <span>
                        <span className="signal-metric-name">{metric.label}</span>
                        <span className="signal-metric-key">{metric.metric_key}</span>
                      </span>
                    </span>
                    <span className="signal-metric-unit">{metric.unit ?? ""}</span>
                  </label>
                );
              })}
            </div>
          ))
        )}
      </div>

      <div className="signal-selector-footer">
        <button type="button" className="rmc-overlay-toggle" onClick={onClear} disabled={selectedKeys.length === 0}>
          Clear selection
        </button>
      </div>
    </div>
  );
}
