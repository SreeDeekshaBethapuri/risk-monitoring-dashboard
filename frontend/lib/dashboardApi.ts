import { apiFetch } from "@/lib/api";
import type {
  HoverResponse,
  LandingResponse,
  MetricKey,
  Role,
  RiskFilter,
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
