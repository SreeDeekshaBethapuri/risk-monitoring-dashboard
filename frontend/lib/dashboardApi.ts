import { apiFetch } from "@/lib/api";
import type {
  HoverResponse,
  LandingResponse,
  MetricKey,
  PatientDetailResponse,
  PatientDetailWindowKey,
  Role,
  RiskFilter,
  SignalExplorerAggregation,
  SignalExplorerRangeMode,
  SignalExplorerResponse,
  SortKey,
  SourceFilter,
  WindowKey,
} from "@/types/dashboard";

export interface LandingParams {
  windowKey: WindowKey;
  role: Role;
  risk?: RiskFilter;
  sort?: SortKey;
  source?: SourceFilter;
  search?: string;
}

export function fetchLanding(params: LandingParams): Promise<LandingResponse> {
  const query = new URLSearchParams({
    role: params.role,
    window: params.windowKey,
    risk: params.risk ?? "all",
    sort: params.sort ?? "risk",
    source: params.source ?? "all",
  });
  if (params.search) query.set("search", params.search);
  return apiFetch<LandingResponse>(`/api/dashboard/landing?${query.toString()}`);
}

export interface HoverParams {
  windowKey: WindowKey;
  patientDeviceId: string;
  metricKey: MetricKey;
}

export function fetchHover(params: HoverParams): Promise<HoverResponse> {
  const query = new URLSearchParams({
    window: params.windowKey,
    patient_device_id: params.patientDeviceId,
    metric_key: params.metricKey,
  });
  return apiFetch<HoverResponse>(`/api/dashboard/landing/hover?${query.toString()}`);
}

export interface PatientDetailParams {
  patientDeviceId: string;
  role: Role;
  windowKey: PatientDetailWindowKey;
  source?: SourceFilter;
  compare?: string[];
}

export function fetchPatientDetail(params: PatientDetailParams): Promise<PatientDetailResponse> {
  const query = new URLSearchParams({
    role: params.role,
    window: params.windowKey,
    source: params.source ?? "all",
  });
  if (params.compare && params.compare.length > 0) query.set("compare", params.compare.join(","));
  return apiFetch<PatientDetailResponse>(
    `/api/dashboard/patients/${params.patientDeviceId}/details?${query.toString()}`
  );
}

// --- Signal Explorer (Patient Detail Signals tab) -----------------------
// The old GET .../signals endpoint (and its fetchPatientSignals client)
// has no remaining caller in this repo — the Signals tab exclusively
// uses the explorer endpoint below. See
// backend/app/routes/dashboard.py for the endpoint's own deprecation
// note.

export interface SignalExplorerParams {
  patientDeviceId: string;
  /** Always "all" in practice — the explorer's source/group filter is
   * client-side only (see SignalExplorerSelector), never re-requested
   * per source. Kept as a param for parity with the backend contract. */
  source: SourceFilter;
  metrics: string[];
  rangeMode: SignalExplorerRangeMode;
  /** Used only when rangeMode === "window". Omitted entirely (not even
   * sent as empty) when another mode is active. */
  windowKey?: PatientDetailWindowKey;
  /** ISO 8601, timezone-aware. Used only when rangeMode === "absolute". */
  start?: string;
  end?: string;
  /** ISO 8601, timezone-aware. Used only when rangeMode === "anchor_relative". */
  anchorTs?: string;
  preHours?: number;
  postHours?: number;
  aggregation: SignalExplorerAggregation;
  /** Severity symptom keys only (never behavioral) — see
   * SignalExplorer.tsx's group-based partitioning. */
  symptomKeys: string[];
  symptomThreshold: number;
  symptomGapHours: number;
}

/** Builds the request so exactly one range mode's params are ever sent
 * — the backend rejects a request that mixes window/absolute/anchor
 * params (see backend/app/services/signal_explorer_service.py's
 * _resolve_range). `signal` supports request cancellation via
 * AbortController; the caller is responsible for aborting stale
 * in-flight requests when inputs change again. */
export function fetchSignalExplorer(
  params: SignalExplorerParams,
  signal?: AbortSignal
): Promise<SignalExplorerResponse> {
  const query = new URLSearchParams({
    source: params.source,
    aggregation: params.aggregation,
    symptom_threshold: String(params.symptomThreshold),
    symptom_gap_hours: String(params.symptomGapHours),
  });

  if (params.metrics.length > 0) query.set("metrics", params.metrics.join(","));
  if (params.symptomKeys.length > 0) query.set("symptom_keys", params.symptomKeys.join(","));

  if (params.rangeMode === "absolute" && params.start && params.end) {
    query.set("start", params.start);
    query.set("end", params.end);
  } else if (params.rangeMode === "anchor_relative" && params.anchorTs) {
    query.set("anchor_ts", params.anchorTs);
    if (params.preHours != null) query.set("pre_hours", String(params.preHours));
    if (params.postHours != null) query.set("post_hours", String(params.postHours));
  } else if (params.windowKey) {
    query.set("window", params.windowKey);
  }
  // Otherwise: no range param at all — the backend defaults to the
  // 24h patient-relative window, same as omitting `window` entirely.

  return apiFetch<SignalExplorerResponse>(
    `/api/dashboard/patients/${params.patientDeviceId}/signal-explorer?${query.toString()}`,
    signal ? { signal } : undefined
  );
}
