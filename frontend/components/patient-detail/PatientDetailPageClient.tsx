"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";

import { ApiError } from "@/lib/api";
import { fetchPatientDetail } from "@/lib/dashboardApi";
import type { PatientDetailResponse, PatientDetailWindowKey, Role, SourceFilter } from "@/types/dashboard";
import { PatientDetailHeader } from "./PatientDetailHeader";
import { PatientDetailControlBar } from "./PatientDetailControlBar";
import { RiskStoryCard } from "./RiskStoryCard";
import { RiskTimelineGraph } from "./RiskTimelineGraph";
import { RankedMetricCard } from "./RankedMetricCard";
import { SymptomBurdenCard } from "./SymptomBurdenCard";
import { PatientDetailTabs, type DetailTab } from "./PatientDetailTabs";
import { RoleActionsPanel } from "./RoleActionsPanel";
import { SignalsTab } from "./SignalsTab";

const VALID_WINDOWS: PatientDetailWindowKey[] = ["24h", "48h", "72h", "7d", "14d", "all"];
const VALID_ROLES: Role[] = ["clinician", "research_ops"];

function parseWindowParam(value: string | null): PatientDetailWindowKey {
  return (VALID_WINDOWS as string[]).includes(value ?? "") ? (value as PatientDetailWindowKey) : "24h";
}

function parseRoleParam(value: string | null): Role {
  return (VALID_ROLES as string[]).includes(value ?? "") ? (value as Role) : "clinician";
}

export function PatientDetailPageClient() {
  const params = useParams<{ patientDeviceId: string }>();
  const searchParams = useSearchParams();
  const patientDeviceId = params.patientDeviceId;

  // Role is fixed for the lifetime of a page view (set by the landing
  // link's ?role=... query param) — there's no in-page role switcher.
  const role = useMemo(() => parseRoleParam(searchParams.get("role")), [searchParams]);
  const [windowKey, setWindowKey] = useState<PatientDetailWindowKey>(() =>
    parseWindowParam(searchParams.get("window"))
  );
  const [source, setSource] = useState<SourceFilter>("all");
  const [activeTab, setActiveTab] = useState<DetailTab>("overview");
  const [overlayMetricKey, setOverlayMetricKey] = useState<string | null>(null);

  const [data, setData] = useState<PatientDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Loading/error/notFound reset at fetch start (not derivable from
    // render state alone — same precedent as dashboard/page.tsx).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    setNotFound(false);

    fetchPatientDetail({ patientDeviceId, role, windowKey, source })
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(err instanceof Error ? err.message : "Unable to reach the dashboard API.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [patientDeviceId, role, windowKey, source]);

  useEffect(() => {
    if (overlayMetricKey && data && !data.metrics.some((m) => m.metric_key === overlayMetricKey)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOverlayMetricKey(null);
    }
  }, [data, overlayMetricKey]);

  const overlayMetric = useMemo(
    () => data?.metrics.find((m) => m.metric_key === overlayMetricKey) ?? null,
    [data, overlayMetricKey]
  );

  return (
    <div className="rmd-patient-detail">
      <div className="page-shell">
        <PatientDetailControlBar
          windowKey={windowKey}
          onWindowKeyChange={setWindowKey}
          source={source}
          onSourceChange={setSource}
          windowLabel={data?.window.label ?? null}
        />

        {data && (
          <div className="detail-header-card">
            <PatientDetailHeader patient={data.patient} updatedAt={data.current_risk.updated_at} />
            <PatientDetailTabs active={activeTab} onChange={setActiveTab} />
          </div>
        )}

        {notFound ? (
          <div className="rmd-state-banner rmd-state-error">
            <p>Patient not found.</p>
            <p className="rmd-state-detail">
              No patient exists with ID {patientDeviceId}. <Link href="/dashboard">Return to the dashboard</Link>.
            </p>
          </div>
        ) : error ? (
          <div className="rmd-state-banner rmd-state-error">
            <p>Couldn&apos;t reach the dashboard API.</p>
            <p className="rmd-state-detail">{error}</p>
          </div>
        ) : data ? (
          // `data` takes precedence over `loading` here (not the other
          // way around): windowKey/source changes re-run the fetch
          // effect above and set loading=true again, but once we have
          // a successful response we keep rendering it (stale) through
          // that refetch instead of unmounting this whole subtree.
          // Unmounting would destroy <SignalsTab>/<SignalExplorer>'s
          // internal state (selected signals, zoom/anchor state, etc.)
          // on every single global source or window change — that was
          // the actual cause of "switching source clears my Signals
          // selection," not anything in the Signals selector itself.
          <>
            {loading && (
              <div className="rmd-state-banner" style={{ marginBottom: 6, padding: "8px 16px" }}>
                Refreshing…
              </div>
            )}
            {activeTab === "overview" && (
              <>
                <RiskStoryCard currentRisk={data.current_risk} />
                <div className="detail-two-col">
                  <div className="detail-left-col">
                    <div className="graph-card">
                      <div className="graph-card-header">
                        <div>
                          <div className="graph-card-title">
                            Risk timeline — {data.window.label ?? windowKey}
                          </div>
                          <div className="graph-card-sub">
                            Hover the chart for point-in-time drivers and metric values.
                          </div>
                        </div>
                      </div>
                      <RiskTimelineGraph points={data.risk_timeline} overlayMetric={overlayMetric} />
                    </div>
                  </div>
                  <div className="detail-right-col">
                    {data.metrics.length > 0 && (
                      <div style={{ marginBottom: 10 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--rmd-text)" }}>
                          Metrics ranked by contribution
                        </div>
                        <div style={{ fontSize: 11, color: "var(--rmd-text3)" }}>
                          Highest to lowest. Toggle a metric to overlay it on the graph.
                        </div>
                      </div>
                    )}
                    {data.metrics.length === 0 ? (
                      <div className="rmc-empty">Metric cards aren&apos;t shown for the Symptoms source.</div>
                    ) : (
                      data.metrics.map((metric) => (
                        <RankedMetricCard
                          key={metric.metric_key}
                          metric={metric}
                          isOverlayed={overlayMetricKey === metric.metric_key}
                          onToggleOverlay={() =>
                            setOverlayMetricKey((cur) => (cur === metric.metric_key ? null : metric.metric_key))
                          }
                        />
                      ))
                    )}
                  </div>
                </div>
              </>
            )}

            {activeTab === "symptoms" && <SymptomBurdenCard symptoms={data.symptoms} />}

            {activeTab === "signals" && (
              <SignalsTab
                patientDeviceId={patientDeviceId}
                windowKey={windowKey}
                windowLabel={data.window.label}
                source={source}
              />
            )}

            {activeTab === "comments" && (
              <RoleActionsPanel
                title="Comments & acknowledgements"
                description="Commenting and acknowledgement actions are not implemented yet — nothing entered here is saved."
                actions={data.role_actions.filter((a) => a.key === "comment" || a.key === "acknowledge")}
              />
            )}
          </>
        ) : loading ? (
          <div className="rmd-state-banner">Loading patient…</div>
        ) : null}
      </div>
    </div>
  );
}
