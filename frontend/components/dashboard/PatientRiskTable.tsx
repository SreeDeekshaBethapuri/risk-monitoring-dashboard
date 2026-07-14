"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { fetchHover } from "@/lib/dashboardApi";
import type { HoverResponse, MetricKey, PatientLandingRow, PopupMode, Role, WindowKey } from "@/types/dashboard";
import { MetricTooltip } from "./MetricTooltip";
import { PatientRiskRow } from "./PatientRiskRow";

interface PatientRiskTableProps {
  patients: PatientLandingRow[];
  windowKey: WindowKey;
  role: Role;
  popupMode: PopupMode;
}

interface ActiveTooltip {
  patientDeviceId: string;
  metricKey: MetricKey;
  anchorRect: DOMRect;
}

const HOVER_OPEN_DELAY_MS = 120;
const HOVER_CLOSE_DELAY_MS = 150;

export function PatientRiskTable({ patients, windowKey, role, popupMode }: PatientRiskTableProps) {
  const [active, setActive] = useState<ActiveTooltip | null>(null);
  const [hoverData, setHoverData] = useState<HoverResponse | null>(null);
  const [hoverLoading, setHoverLoading] = useState(false);

  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);

  const cancelScheduledClose = useCallback(() => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    closeTimer.current = setTimeout(() => setActive(null), HOVER_CLOSE_DELAY_MS);
  }, []);

  const closeNow = useCallback(() => {
    if (openTimer.current) clearTimeout(openTimer.current);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setActive(null);
  }, []);

  const openTooltip = useCallback(
    (patientDeviceId: string, metricKey: MetricKey, element: HTMLElement) => {
      cancelScheduledClose();
      const anchorRect = element.getBoundingClientRect();
      setActive({ patientDeviceId, metricKey, anchorRect });
      setHoverLoading(true);
      setHoverData(null);
      const thisRequest = ++requestId.current;
      fetchHover({ windowKey, patientDeviceId, metricKey })
        .then((result) => {
          if (requestId.current === thisRequest) setHoverData(result);
        })
        .catch(() => {
          if (requestId.current === thisRequest) setHoverData(null);
        })
        .finally(() => {
          if (requestId.current === thisRequest) setHoverLoading(false);
        });
    },
    [windowKey, cancelScheduledClose]
  );

  useEffect(() => {
    if (popupMode !== "click") return;
    function handleDocClick(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-pid]") && !target.closest(".tooltip")) {
        closeNow();
      }
    }
    document.addEventListener("click", handleDocClick);
    return () => document.removeEventListener("click", handleDocClick);
  }, [popupMode, closeNow]);

  useEffect(
    () => () => {
      if (openTimer.current) clearTimeout(openTimer.current);
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    []
  );

  const getHandlers = useCallback(
    (patientDeviceId: string, metricKey: MetricKey) => {
      if (popupMode === "click") {
        return {
          onClick: (e: React.MouseEvent<HTMLDivElement>) => {
            e.stopPropagation();
            openTooltip(patientDeviceId, metricKey, e.currentTarget);
          },
        };
      }
      return {
        onMouseEnter: (e: React.MouseEvent<HTMLDivElement>) => {
          cancelScheduledClose();
          const el = e.currentTarget;
          openTimer.current = setTimeout(() => openTooltip(patientDeviceId, metricKey, el), HOVER_OPEN_DELAY_MS);
        },
        onMouseLeave: () => {
          if (openTimer.current) clearTimeout(openTimer.current);
          scheduleClose();
        },
      };
    },
    [popupMode, openTooltip, scheduleClose, cancelScheduledClose]
  );

  return (
    <>
      <div className="table-wrap">
        <table>
          <thead>
            <tr className="group-head">
              <th className="col-patient" rowSpan={2} style={{ textAlign: "left" }}>
                Patient
              </th>
              <th className="col-risk" rowSpan={2}>
                Composite Risk
              </th>
              <th colSpan={5} className="group-band band-cardio domain-cardio-start">
                Cardiovascular
              </th>
              <th colSpan={1} className="group-band band-resp domain-resp-start">
                Respiratory
              </th>
              <th colSpan={2} className="group-band band-activity domain-activity-start">
                Activity &amp; Recovery
              </th>
              <th colSpan={1} className="group-band band-symptoms domain-symptoms-start domain-symptoms-end">
                Symptoms
              </th>
              <th className="col-action domain-action-start" rowSpan={2}>
                Action
              </th>
            </tr>
            <tr>
              <th className="col-metric domain-cardio-start">HR</th>
              <th className="col-metric">SYS BP</th>
              <th className="col-metric">DIA BP</th>
              <th className="col-metric">CO</th>
              <th className="col-metric">MAP</th>
              <th className="col-metric domain-resp-start">RR</th>
              <th className="col-metric domain-activity-start">Steps</th>
              <th className="col-metric">Sleep</th>
              <th className="col-metric domain-symptoms-start domain-symptoms-end">Overview</th>
            </tr>
          </thead>
          <tbody>
            {patients.map((patient) => (
              <PatientRiskRow
                key={patient.patient_device_id}
                patient={patient}
                role={role}
                windowKey={windowKey}
                getHandlers={(metricKey) => getHandlers(patient.patient_device_id, metricKey)}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-footer">
        <span className="patient-total">
          {patients.length} patient{patients.length !== 1 ? "s" : ""} shown
        </span>
      </div>
      {active && (
        <MetricTooltip
          anchorRect={active.anchorRect}
          loading={hoverLoading}
          data={hoverData}
          showCloseButton={popupMode === "click"}
          onClose={closeNow}
          onMouseEnter={cancelScheduledClose}
          onMouseLeave={scheduleClose}
        />
      )}
    </>
  );
}
