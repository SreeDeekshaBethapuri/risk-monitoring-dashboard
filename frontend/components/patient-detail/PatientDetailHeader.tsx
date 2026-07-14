import Link from "next/link";

import type { PatientDetailPatient } from "@/types/dashboard";

function formatFreshness(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const minutes = (Date.now() - date.getTime()) / 60000;
  if (minutes < 1) return "• Updated just now";
  if (minutes < 60) return `• Updated ${Math.round(minutes)} min ago`;
  const hours = minutes / 60;
  if (hours < 24) return `• Updated ${Math.round(hours)} hr ago`;
  return `• Updated ${Math.round(hours / 24)}d ago`;
}

interface PatientDetailHeaderProps {
  patient: PatientDetailPatient;
  updatedAt: string | null;
}

export function PatientDetailHeader({ patient, updatedAt }: PatientDetailHeaderProps) {
  const freshness = formatFreshness(updatedAt);

  return (
    <div className="detail-topbar">
      <Link href="/dashboard" className="back-btn">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
        All Patients
      </Link>
      <span className="topbar-divider" />
      <span className="detail-name">{patient.display_name}</span>
      <span className="detail-id">#{patient.patient_device_id}</span>
      {patient.patient_code && <span className="detail-ward">{patient.patient_code}</span>}
      {patient.location_label && <span className="detail-ward">{patient.location_label}</span>}
      {freshness && <span className="topbar-freshness">{freshness}</span>}
    </div>
  );
}
