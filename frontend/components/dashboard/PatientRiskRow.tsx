import { RISK_COLOR_VAR, TREND_SYMBOL, type MetricKey, type PatientLandingRow, type Role, type WindowKey } from "@/types/dashboard";
import { ActivityMetricCell } from "./ActivityMetricCell";
import { MetricCell } from "./MetricCell";
import { RoleActionCell } from "./RoleActionCell";
import { SymptomBucketCell } from "./SymptomBucketCell";

type CellHandlers = {
  onMouseEnter?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onMouseLeave?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
};

interface PatientRiskRowProps {
  patient: PatientLandingRow;
  role: Role;
  windowKey: WindowKey;
  getHandlers: (metricKey: MetricKey) => CellHandlers;
}

function freshness(seconds: number | null): { className: string; label: string } {
  if (seconds == null) return { className: "freshness-dot old", label: "No data yet" };
  const mins = seconds / 60;
  if (mins <= 5) return { className: "freshness-dot", label: "Updated just now" };
  if (mins <= 15) return { className: "freshness-dot stale", label: `Updated ${Math.round(mins)} min ago` };
  if (mins < 60) return { className: "freshness-dot old", label: `Updated ${Math.round(mins)} min ago` };
  return { className: "freshness-dot old", label: `Updated ${Math.round(mins / 60)} hr ago` };
}

export function PatientRiskRow({ patient, role, windowKey, getHandlers }: PatientRiskRowProps) {
  const riskColor = patient.risk_level ? RISK_COLOR_VAR[patient.risk_level] ?? "var(--rmd-text3)" : "var(--rmd-text3)";
  const displayScore = patient.risk_score != null ? Math.round(patient.risk_score * 100) : null;
  const fresh = freshness(patient.data_freshness.anchor_age_seconds);

  return (
    <tr className={patient.risk_level === "critical" ? "row-critical" : undefined}>
      <td className="patient-cell">
        <span className="row-risk-strip" style={{ background: riskColor }} />
        <div className="patient-name">{patient.patient_label}</div>
        <div className="patient-id">#{patient.patient_device_id}</div>
        <div className="patient-freshness">
          <span className={fresh.className} />
          {fresh.label}
        </div>
      </td>

      <td>
        <div className="risk-cell-wrap" style={{ cursor: "default" }}>
          <div className="risk-bar">
            <span className="risk-dot" style={{ background: riskColor }} />
            <span className="risk-label-text">{patient.risk_level ?? "unknown"}</span>
            {displayScore != null && <span className="risk-score-badge">{displayScore}</span>}
            {patient.risk_trend && (
              <span className="risk-trend">{TREND_SYMBOL[patient.risk_trend] ?? ""}</span>
            )}
          </div>
        </div>
      </td>

      <MetricCell
        metricKey="hr"
        data={patient.metric_latest.hr}
        patientDeviceId={patient.patient_device_id}
        domainStart="cardio"
        {...getHandlers("hr")}
      />
      <MetricCell
        metricKey="sys_bp"
        data={patient.metric_latest.sys_bp}
        patientDeviceId={patient.patient_device_id}
        {...getHandlers("sys_bp")}
      />
      <MetricCell
        metricKey="dia_bp"
        data={patient.metric_latest.dia_bp}
        patientDeviceId={patient.patient_device_id}
        {...getHandlers("dia_bp")}
      />
      <MetricCell
        metricKey="co"
        data={patient.metric_latest.co}
        patientDeviceId={patient.patient_device_id}
        {...getHandlers("co")}
      />
      <MetricCell
        metricKey="map"
        data={patient.metric_latest.map}
        patientDeviceId={patient.patient_device_id}
        {...getHandlers("map")}
      />
      <MetricCell
        metricKey="rr"
        data={patient.metric_latest.rr}
        patientDeviceId={patient.patient_device_id}
        domainStart="resp"
        {...getHandlers("rr")}
      />
      <ActivityMetricCell
        metricKey="steps"
        data={patient.metric_latest.steps}
        patientDeviceId={patient.patient_device_id}
        domainStart
        {...getHandlers("steps")}
      />
      <ActivityMetricCell
        metricKey="sleep_hours"
        data={patient.metric_latest.sleep_hours}
        patientDeviceId={patient.patient_device_id}
        {...getHandlers("sleep_hours")}
      />

      <SymptomBucketCell summary={patient.symptom_summary} items={patient.symptom_items} />

      <RoleActionCell patient={patient} role={role} windowKey={windowKey} />
    </tr>
  );
}
