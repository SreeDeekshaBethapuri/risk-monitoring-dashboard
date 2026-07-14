"use client";

import { useEffect, useState } from "react";

import "./dashboard.css";
import { DashboardControlBar } from "@/components/dashboard/DashboardControlBar";
import { DashboardLegend } from "@/components/dashboard/DashboardLegend";
import { DashboardTopbar } from "@/components/dashboard/DashboardTopbar";
import { PatientRiskTable } from "@/components/dashboard/PatientRiskTable";
import { fetchLanding } from "@/lib/dashboardApi";
import type {
  LandingResponse,
  PopupMode,
  Role,
  RiskFilter,
  SortKey,
  SourceFilter,
  WindowKey,
} from "@/types/dashboard";

const SEARCH_DEBOUNCE_MS = 300;

export default function DashboardPage() {
  const [windowKey, setWindowKey] = useState<WindowKey>("24h");
  const [risk, setRisk] = useState<RiskFilter>("all");
  const [sort, setSort] = useState<SortKey>("risk");
  const [source, setSource] = useState<SourceFilter>("all");
  const [role, setRole] = useState<Role>("clinician");
  const [popupMode, setPopupMode] = useState<PopupMode>("hover");

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const [data, setData] = useState<LandingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    // Loading/error reset at fetch start (not derivable from render state
    // alone — there's no external store to sync from, just a plain fetch).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);

    fetchLanding({ windowKey, role, risk, sort, source, search: search || undefined })
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to reach the dashboard API.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [windowKey, role, risk, sort, source, search]);

  const patients = data?.patients ?? [];

  return (
    <div className="rmd-dashboard">
      <div className="page-shell">
        <DashboardControlBar
          windowKey={windowKey}
          onWindowKeyChange={setWindowKey}
          source={source}
          onSourceChange={setSource}
          sort={sort}
          onSortChange={setSort}
        />
        <DashboardLegend />
        <DashboardTopbar
          patientCount={patients.length}
          risk={risk}
          onRiskChange={setRisk}
          search={searchInput}
          onSearchChange={setSearchInput}
          role={role}
          onRoleChange={setRole}
          popupMode={popupMode}
          onPopupModeChange={setPopupMode}
        />

        {error ? (
          <div className="rmd-state-banner rmd-state-error">
            <p>Couldn&apos;t reach the dashboard API.</p>
            <p className="rmd-state-detail">{error}</p>
          </div>
        ) : loading ? (
          <div className="rmd-state-banner">Loading patients…</div>
        ) : data && patients.length === 0 ? (
          <div className="rmd-state-banner">{data.message}</div>
        ) : (
          <PatientRiskTable patients={patients} windowKey={windowKey} role={role} popupMode={popupMode} />
        )}
      </div>
    </div>
  );
}
