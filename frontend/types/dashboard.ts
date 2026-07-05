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
