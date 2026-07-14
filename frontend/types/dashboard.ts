export type WindowKey = "6h" | "12h" | "24h" | "72h" | "7d" | "14d" | "all";
export type RiskFilter = "all" | "critical" | "high" | "mild" | "low" | "stable";
export type SortKey = "risk" | "name" | "id" | "updated";
export type SourceFilter = "all" | "vitalstream" | "fitbit" | "symptoms";
export type Role = "clinician" | "research_ops";
export type PopupMode = "hover" | "click";
export type MetricKey =
  | "hr"
  | "sys_bp"
  | "dia_bp"
  | "map"
  | "rr"
  | "co"
  | "steps"
  | "sleep_hours";

export interface ActionFlags {
  can_view_details: boolean;
  can_comment: boolean;
  can_acknowledge: boolean;
  can_open_signal_explorer: boolean;
  can_view_data_status: boolean;
}

export interface DataFreshness {
  anchor_age_seconds: number | null;
  refreshed_age_seconds: number | null;
}

/** One entry of PatientLandingRow.metric_latest — everything a table
 * cell needs to render severity color + trend arrow without a hover
 * fetch. severity/trend/percent_of_reference come from the backend's
 * derived.metric_severity()/derived.metric_trend() SQL helpers. */
export interface MetricCellData {
  value: number | null;
  unit: string | null;
  severity: string | null;
  trend: string | null;
  observed_at: string | null;
  percent_of_reference: number | null;
}

export interface SymptomCount {
  severe: number;
  moderate: number;
  mild: number;
}

export interface SymptomItem {
  symptom_key: string;
  score: number;
  severity: "severe" | "moderate" | "mild";
  observed_at: string;
}

export interface PatientLandingRow {
  patient_device_id: string;
  patient_label: string;
  ward: string | null;
  window_key: string;
  snapshot_window_start: string | null;
  snapshot_window_end: string | null;
  anchor_at: string | null;
  refreshed_at: string;
  risk_score: number | null;
  risk_level: string | null;
  risk_trend: string | null;
  metric_latest: Record<string, MetricCellData>;
  symptom_summary: SymptomCount;
  symptom_items: SymptomItem[];
  source_status: Record<string, string>;
  data_freshness: DataFreshness;
  ack_status: string | null;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  ack_comment: string | null;
  actions: ActionFlags;
}

export interface LandingFilters {
  window: string;
  risk: string;
  sort: string;
  search: string | null;
  source: string;
  role: string;
}

export interface LandingResponse {
  status: "ok" | "schema_not_mapped";
  message: string;
  role: string;
  generated_at: string;
  filters: LandingFilters;
  window: { window_key: string; relative_to: string };
  patients: PatientLandingRow[];
}

export interface HoverResponse {
  status: "ok" | "not_found";
  message: string;
  patient_device_id: string | null;
  window_key: string | null;
  metric_key: string | null;
  label: string | null;
  unit: string | null;
  current_value: number | null;
  min_value: number | null;
  max_value: number | null;
  avg_value: number | null;
  baseline_value: number | null;
  severity: string | null;
  trend: string | null;
  normal_min: number | null;
  normal_max: number | null;
  series_values: number[];
  series_timestamps: string[];
  comparison_text: string | null;
  refreshed_at: string | null;
}

/** Shared risk/severity -> CSS custom property lookup (5-tier risk_level and
 * 4-tier hover severity both fit this map; "medium"/absent keys fall back). */
export const RISK_COLOR_VAR: Record<string, string> = {
  critical: "var(--rmd-critical)",
  high: "var(--rmd-high)",
  mild: "var(--rmd-mild)",
  low: "var(--rmd-low)",
  stable: "var(--rmd-stable)",
};

export const TREND_SYMBOL: Record<string, string> = {
  up: "▲",
  down: "▼",
  stable: "■",
};

// --- Patient detail page ---------------------------------------------

/** Distinct from WindowKey above (no 6h/12h; adds 48h) — see
 * backend/app/services/patient_detail_windows.py. */
export type PatientDetailWindowKey = "24h" | "48h" | "72h" | "7d" | "14d" | "all";

export interface PatientDetailPatient {
  patient_device_id: string;
  display_name: string;
  patient_code: string | null;
  location_label: string | null;
}

export interface PatientDetailWindow {
  key: string;
  start_at: string | null;
  end_at: string | null;
  anchor_at: string | null;
  label: string | null;
}

export interface AvailableMetric {
  metric_key: string;
  label: string;
  source: string | null;
  unit: string | null;
}

export interface PatientDetailFilters {
  source: string;
  available_sources: string[];
  available_metrics: AvailableMetric[];
  compare_metric_keys: string[];
}

/** Always sourced from the precomputed 24h landing snapshot, independent
 * of window below — see CurrentRisk in backend/app/schemas/patient_detail.py. */
export interface CurrentRisk {
  score: number | null;
  level: string | null;
  trend_label: string | null;
  top_driver: string | null;
  drivers: string[];
  updated_at: string | null;
  baseline_label: string | null;
}

export interface RiskTimelineHoverMetricValue {
  value: number;
  unit: string | null;
  severity: string | null;
}

export interface RiskTimelineHover {
  label: string | null;
  top_drivers: string[];
  symptom_flags: string[];
  metric_values: Record<string, RiskTimelineHoverMetricValue>;
}

export interface RiskTimelinePoint {
  observed_at: string;
  score: number;
  hover: RiskTimelineHover | null;
}

export interface MetricPoint {
  observed_at: string;
  value: number;
  normalized_value: number | null;
  risk_score: number | null;
}

export interface MetricStats {
  min: number | null;
  max: number | null;
  avg: number | null;
  vs_reference: number | null;
}

export interface PatientMetric {
  metric_key: string;
  label: string;
  unit: string | null;
  source: string | null;
  current_value: number | null;
  severity: string | null;
  /** Heuristic display proxy, not a real clinical attribution model. */
  contribution_score: number | null;
  stats: MetricStats | null;
  points: MetricPoint[];
}

export interface SymptomSummaryItem {
  name: string;
  category: string | null;
  current_label: string | null;
  severe_count: number;
  present_count: number;
  low_none_count: number;
}

export interface RoleAction {
  key: string;
  label: string;
  enabled: boolean;
  reason: string | null;
}

export interface PatientDetailResponse {
  patient: PatientDetailPatient;
  window: PatientDetailWindow;
  filters: PatientDetailFilters;
  current_risk: CurrentRisk;
  risk_timeline: RiskTimelinePoint[];
  metrics: PatientMetric[];
  symptoms: SymptomSummaryItem[];
  behavioral_summary: Record<string, unknown> | null;
  role_actions: RoleAction[];
}

// --- Signal Explorer shared metric-metadata/point/stats shapes --------
// These three are used by both AvailableSignal-consuming code and by
// SignalExplorerLane below (see SignalExplorerLane.points/stats) — the
// old PatientSignalsResponse/SignalSeries/SignalAggregation types that
// used to sit alongside these were removed once the old GET .../signals
// frontend caller (fetchPatientSignals) was deleted; these three types
// were kept because SignalExplorerLane still reuses them structurally.

export interface AvailableSignal {
  metric_key: string;
  label: string;
  unit: string | null;
  group: string;
  source: string;
}

/** min/max/count are populated only when aggregation != "raw". */
export interface SignalPoint {
  observed_at: string;
  value: number;
  min: number | null;
  max: number | null;
  count: number | null;
}

export interface SignalStats {
  latest: number | null;
  min: number | null;
  max: number | null;
  avg: number | null;
  count: number;
}

// --- Patient detail: Signal Explorer (Signals tab) ---------------------
// Mirrors backend/app/schemas/signal_explorer.py exactly.

export type SignalExplorerRangeMode = "window" | "absolute" | "anchor_relative";

/** Existing explicit values, plus "auto" — see
 * backend/app/routes/dashboard.py's SignalExplorerAggregationParam. */
export type SignalExplorerAggregation = "raw" | "5m" | "20m" | "hourly" | "daily" | "auto";

export interface SignalExplorerLane {
  metric_key: string;
  label: string;
  unit: string | null;
  group: string;
  source: string;
  points: SignalPoint[];
  stats: SignalStats;
}

export interface SymptomObservation {
  symptom_key: string;
  label: string;
  observed_at: string;
  score: number;
  scale_min: number;
  scale_max: number;
  elevated: boolean;
}

/** Exploratory grouping only — never "clinical episode", "diagnosis",
 * or "confirmed symptom onset" in any UI copy. See
 * backend/app/services/symptom_episodes.py. */
export interface ElevatedSymptomPeriod {
  symptom_key: string;
  label: string;
  threshold: number;
  first_elevated_at: string;
  last_elevated_at: string;
  /** Visualization boundary only — never implies confirmed duration
   * past last_elevated_at. */
  display_end_at: string;
  peak_score: number;
  peak_at: string;
  reading_count: number;
  is_open_at_range_end: boolean;
}

export interface SignalExplorerResponse {
  patient_device_id: string;
  source: string;
  range_mode: SignalExplorerRangeMode;
  resolved_start: string | null;
  resolved_end: string;
  anchor_ts: string | null;
  aggregation_requested: string;
  resolution_used: string;
  /** null only when resolution_used === "raw". */
  bucket_seconds: number | null;
  available_metrics: AvailableSignal[];
  lanes: SignalExplorerLane[];
  symptom_observations: SymptomObservation[];
  elevated_symptom_periods: ElevatedSymptomPeriod[];
  symptom_threshold: number;
  symptom_gap_hours: number;
  warnings: string[];
}
