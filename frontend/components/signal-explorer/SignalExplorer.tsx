"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { fetchSignalExplorer, type SignalExplorerParams } from "@/lib/dashboardApi";
import type {
  AvailableSignal,
  ElevatedSymptomPeriod,
  PatientDetailWindowKey,
  SignalExplorerAggregation,
  SignalExplorerResponse,
  SourceFilter,
  SymptomObservation,
} from "@/types/dashboard";
import { formatAbsoluteFull } from "./chartMath";
import { groupsForSourceFilter } from "./format";
import { DEFAULT_ANCHOR_POST_HOURS, DEFAULT_ANCHOR_PRE_HOURS, MAX_VISIBLE_LANES } from "./constants";
import { SignalExplorerEmptyState } from "./SignalExplorerEmptyState";
import { SignalExplorerErrorBanner, SignalExplorerLoadingOverlay } from "./SignalExplorerStatus";
import { SignalExplorerSelector } from "./SignalExplorerSelector";
import { SignalExplorerToolbar } from "./SignalExplorerToolbar";
import { SignalLaneStack } from "./SignalLaneStack";

type RangeState =
  | { mode: "window" }
  | { mode: "absolute"; start: string; end: string }
  | {
      mode: "anchor_relative";
      anchorTs: string;
      preHours: number;
      postHours: number;
      symptomKey: string;
      symptomLabel: string;
      symptomScore: number;
    };

interface SignalExplorerProps {
  patientDeviceId: string;
  parentWindowKey: PatientDetailWindowKey;
  parentWindowLabel: string | null;
  /** The page's one global source control. Used only to narrow which
   * groups the selector shows — never clears selection, never affects
   * the fetch (see the fetch effect's dependency list and its
   * `source: "all"` comment below). */
  source: SourceFilter;
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function datetimeLocalToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

/** Orchestrates the whole Signal Explorer: owns selection, range/zoom
 * state (with a small history stack for Back), aggregation and
 * symptom-threshold controls, and the fetch lifecycle (AbortController
 * per request, stale in-flight requests always cancelled so only the
 * latest response can ever update state). Everything else
 * (toolbar, selector, lane rendering, hover/drag) is a controlled
 * child of this component. */
export function SignalExplorer({ patientDeviceId, parentWindowKey, parentWindowLabel, source }: SignalExplorerProps) {
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  const [aggregation, setAggregation] = useState<SignalExplorerAggregation>("auto");
  const [symptomThreshold, setSymptomThreshold] = useState(4);
  const [symptomGapHours, setSymptomGapHours] = useState(36);
  const [rangeState, setRangeState] = useState<RangeState>({ mode: "window" });
  // Only the setter is used (always via functional updates) — the
  // history stack itself never needs to be read directly; canGoBack
  // is derived from rangeState.mode instead (see render below).
  const [, setRangeHistory] = useState<RangeState[]>([]);

  const [search, setSearch] = useState("");

  const [customRangeOpen, setCustomRangeOpen] = useState(false);
  const [customRangeStartInput, setCustomRangeStartInput] = useState("");
  const [customRangeEndInput, setCustomRangeEndInput] = useState("");
  const [customRangeError, setCustomRangeError] = useState<string | null>(null);


  const [data, setData] = useState<SignalExplorerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refetching, setRefetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const metaByKeyRef = useRef<Map<string, AvailableSignal>>(new Map());
  const hasFetchedOnceRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    if (!hasFetchedOnceRef.current) setLoading(true);
    else setRefetching(true);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(null);

    const symptomKeys = selectedKeys.filter((k) => metaByKeyRef.current.get(k)?.group === "Symptoms");

    const params: SignalExplorerParams = {
      patientDeviceId,
      // The global source control filters the selector; selected
      // metric keys may span sources. Always request "all" so a
      // VitalStream lane and a Symptoms lane can be plotted together
      // regardless of which source is currently visible in the
      // right-hand panel — `metrics`/`symptomKeys` below (derived from
      // selectedKeys, not from `source`) are what actually determine
      // which sources get fetched.
      source: "all",
      metrics: selectedKeys,
      rangeMode: rangeState.mode,
      windowKey: rangeState.mode === "window" ? parentWindowKey : undefined,
      start: rangeState.mode === "absolute" ? rangeState.start : undefined,
      end: rangeState.mode === "absolute" ? rangeState.end : undefined,
      anchorTs: rangeState.mode === "anchor_relative" ? rangeState.anchorTs : undefined,
      preHours: rangeState.mode === "anchor_relative" ? rangeState.preHours : undefined,
      postHours: rangeState.mode === "anchor_relative" ? rangeState.postHours : undefined,
      aggregation,
      symptomKeys,
      symptomThreshold,
      symptomGapHours,
    };

    fetchSignalExplorer(params, controller.signal)
      .then((result) => {
        setData(result);
        metaByKeyRef.current = new Map(result.available_metrics.map((m) => [m.metric_key, m]));
        hasFetchedOnceRef.current = true;
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : "Unable to reach the dashboard API.");
      })
      .finally(() => {
        setLoading(false);
        setRefetching(false);
      });

    return () => controller.abort();
  }, [patientDeviceId, selectedKeys, rangeState, aggregation, symptomThreshold, symptomGapHours, parentWindowKey]);

  function toggleMetric(key: string) {
    setLimitMessage(null);
    setSelectedKeys((current) => {
      if (current.includes(key)) return current.filter((k) => k !== key);
      if (current.length >= MAX_VISIBLE_LANES) {
        setLimitMessage(`You can compare up to ${MAX_VISIBLE_LANES} signals at once. Remove one to add another.`);
        return current;
      }
      return [...current, key];
    });
  }

  function clearSelection() {
    setLimitMessage(null);
    setSelectedKeys([]);
  }

  function removeLane(key: string) {
    setLimitMessage(null);
    setSelectedKeys((current) => current.filter((k) => k !== key));
  }

  function pushHistoryAndSet(next: RangeState) {
    setRangeHistory((hist) => [...hist, rangeState]);
    setRangeState(next);
    setCustomRangeOpen(false);
    setCustomRangeError(null);
  }

  function handleBack() {
    setRangeHistory((hist) => {
      if (hist.length === 0) {
        setRangeState({ mode: "window" });
        return hist;
      }
      setRangeState(hist[hist.length - 1]);
      return hist.slice(0, -1);
    });
  }

  function handleResetToWindow() {
    setRangeHistory([]);
    setRangeState({ mode: "window" });
    setCustomRangeOpen(false);
  }

  function handleDragZoom(startMs: number, endMs: number) {
    pushHistoryAndSet({ mode: "absolute", start: new Date(startMs).toISOString(), end: new Date(endMs).toISOString() });
  }

  function handleAnchorRequest(observation: SymptomObservation) {
    pushHistoryAndSet({
      mode: "anchor_relative",
      anchorTs: observation.observed_at,
      preHours: DEFAULT_ANCHOR_PRE_HOURS,
      postHours: DEFAULT_ANCHOR_POST_HOURS,
      symptomKey: observation.symptom_key,
      symptomLabel: observation.label,
      symptomScore: observation.score,
    });
    setSelectedKeys((current) =>
      current.includes(observation.symptom_key) || current.length >= MAX_VISIBLE_LANES
        ? current
        : [...current, observation.symptom_key]
    );
  }

  function handleToggleCustomRange() {
    setCustomRangeOpen((open) => {
      const next = !open;
      if (next && data) {
        setCustomRangeStartInput(toDatetimeLocalValue(data.resolved_start));
        setCustomRangeEndInput(toDatetimeLocalValue(data.resolved_end));
        setCustomRangeError(null);
      }
      return next;
    });
  }

  function handleApplyCustomRange() {
    const startIso = datetimeLocalToIso(customRangeStartInput);
    const endIso = datetimeLocalToIso(customRangeEndInput);
    if (!startIso || !endIso) {
      setCustomRangeError("Enter both a start and an end date/time.");
      return;
    }
    if (Date.parse(startIso) >= Date.parse(endIso)) {
      setCustomRangeError("Start must be earlier than end.");
      return;
    }
    setCustomRangeError(null);
    pushHistoryAndSet({ mode: "absolute", start: startIso, end: endIso });
  }

  function handleApplyAnchorHours(preHours: number, postHours: number) {
    if (rangeState.mode !== "anchor_relative") return;
    setRangeState({ ...rangeState, preHours, postHours });
  }

  // Falls back to 0 (not Date.now()) when there's no response yet —
  // this value is only ever passed to SignalLaneStack, which only
  // renders once `data` is non-null, so the fallback is never actually
  // used to draw anything; it just needs to be a pure value.
  const domainEndMs = data ? Date.parse(data.resolved_end) : 0;
  const domainStartMs = useMemo(() => {
    if (data?.resolved_start) return Date.parse(data.resolved_start);
    const allTimes: number[] = [];
    if (data) {
      for (const lane of data.lanes) for (const p of lane.points) allTimes.push(Date.parse(p.observed_at));
      for (const obs of data.symptom_observations) allTimes.push(Date.parse(obs.observed_at));
    }
    if (allTimes.length > 0) return Math.min(...allTimes);
    return domainEndMs - 24 * 3_600_000;
    // domainEndMs is derived from `data` on every render, so this only
    // needs to react to `data` itself changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const symptomObservationsByKey = useMemo(() => {
    const map = new Map<string, SymptomObservation[]>();
    for (const obs of data?.symptom_observations ?? []) {
      const list = map.get(obs.symptom_key) ?? [];
      list.push(obs);
      map.set(obs.symptom_key, list);
    }
    return map;
  }, [data]);

  const elevatedPeriodsByKey = useMemo(() => {
    const map = new Map<string, ElevatedSymptomPeriod[]>();
    for (const period of data?.elevated_symptom_periods ?? []) {
      const list = map.get(period.symptom_key) ?? [];
      list.push(period);
      map.set(period.symptom_key, list);
    }
    return map;
  }, [data]);

  const rangeDescription = (() => {
    if (rangeState.mode === "window") {
      return parentWindowLabel ? `${parentWindowLabel} (patient-relative)` : "Patient-relative window";
    }
    if (rangeState.mode === "absolute") {
      if (!data) return "Custom range";
      return `${formatAbsoluteFull(Date.parse(data.resolved_start ?? rangeState.start))} – ${formatAbsoluteFull(
        Date.parse(data.resolved_end)
      )}`;
    }
    return `${rangeState.preHours}h before / ${rangeState.postHours}h after ${rangeState.symptomLabel} score ${
      rangeState.symptomScore
    } (${formatAbsoluteFull(Date.parse(rangeState.anchorTs))})`;
  })();

  const anchorMs = rangeState.mode === "anchor_relative" ? Date.parse(rangeState.anchorTs) : null;
  const anchorSymptomKey = rangeState.mode === "anchor_relative" ? rangeState.symptomKey : null;
  const hasElevatedPeriods = elevatedPeriodsByKey.size > 0;
  // Selector visibility filter only — see the `source` prop's own
  // doc comment and the fetch effect above (source is not one of its
  // dependencies).
  const visibleGroups = groupsForSourceFilter(source);

  return (
    <div className="signal-explorer detail-two-col signals-two-col">
      <div className="detail-left-col">
        <div className="graph-card se-graph-card">
          <SignalExplorerToolbar
            key={rangeState.mode === "anchor_relative" ? `anchor-${rangeState.anchorTs}` : rangeState.mode}
            rangeMode={rangeState.mode}
            rangeDescription={rangeDescription}
            aggregation={aggregation}
            onAggregationChange={setAggregation}
            resolutionUsed={data?.resolution_used ?? null}
            warnings={data?.warnings ?? []}
            canGoBack={rangeState.mode !== "window"}
            onBack={handleBack}
            showResetToWindow={rangeState.mode !== "window"}
            onResetToWindow={handleResetToWindow}
            customRangeOpen={customRangeOpen}
            onToggleCustomRange={handleToggleCustomRange}
            customRangeStart={customRangeStartInput}
            customRangeEnd={customRangeEndInput}
            onCustomRangeStartChange={setCustomRangeStartInput}
            onCustomRangeEndChange={setCustomRangeEndInput}
            onApplyCustomRange={handleApplyCustomRange}
            customRangeError={customRangeError}
            anchorActive={rangeState.mode === "anchor_relative"}
            initialPreHours={rangeState.mode === "anchor_relative" ? rangeState.preHours : DEFAULT_ANCHOR_PRE_HOURS}
            initialPostHours={rangeState.mode === "anchor_relative" ? rangeState.postHours : DEFAULT_ANCHOR_POST_HOURS}
            onApplyAnchorHours={handleApplyAnchorHours}
          />

          <div className="se-chart-area">
            {error && !data ? (
              <SignalExplorerErrorBanner message={error} />
            ) : loading && !data ? (
              <div className="rmc-empty">Loading signals…</div>
            ) : selectedKeys.length === 0 ? (
              <SignalExplorerEmptyState />
            ) : data ? (
              <>
                {error && <SignalExplorerErrorBanner message={error} inline />}
                {refetching && <SignalExplorerLoadingOverlay />}
                <SignalLaneStack
                  lanes={data.lanes}
                  domainStartMs={domainStartMs}
                  domainEndMs={domainEndMs}
                  rangeMode={rangeState.mode}
                  anchorMs={anchorMs}
                  anchorSymptomKey={anchorSymptomKey}
                  symptomObservationsByKey={symptomObservationsByKey}
                  elevatedPeriodsByKey={elevatedPeriodsByKey}
                  onAnchorRequest={handleAnchorRequest}
                  onDragZoom={handleDragZoom}
                  onRemoveLane={removeLane}
                />
                {hasElevatedPeriods && (
                  <div className="se-caption">
                    <strong>Elevated symptom period</strong> — grouped from recorded symptom scores using the
                    selected threshold and reporting-gap rule. Not a clinical diagnosis or confirmed duration.
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      </div>

      <div className="detail-right-col">
        <SignalExplorerSelector
          availableMetrics={data?.available_metrics ?? []}
          selectedKeys={selectedKeys}
          onToggle={toggleMetric}
          onClear={clearSelection}
          limitMessage={limitMessage}
          maxLanes={MAX_VISIBLE_LANES}
          search={search}
          onSearchChange={setSearch}
          visibleGroups={visibleGroups}
          symptomThreshold={symptomThreshold}
          onSymptomThresholdChange={setSymptomThreshold}
          symptomGapHours={symptomGapHours}
          onSymptomGapHoursChange={setSymptomGapHours}
        />
      </div>
    </div>
  );
}
