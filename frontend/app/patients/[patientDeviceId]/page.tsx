import { Suspense } from "react";

import "./patient-detail.css";
import { PatientDetailPageClient } from "@/components/patient-detail/PatientDetailPageClient";

// PatientDetailPageClient uses useSearchParams (role/window initial
// values), which requires a Suspense boundary at the page level to
// avoid a production build failure — see Next.js's
// "Missing Suspense boundary with useSearchParams" doc.
function PatientDetailFallback() {
  return (
    <div className="rmd-patient-detail">
      <div className="page-shell">
        <div className="rmd-state-banner">Loading patient…</div>
      </div>
    </div>
  );
}

export default function PatientDetailPage() {
  return (
    <Suspense fallback={<PatientDetailFallback />}>
      <PatientDetailPageClient />
    </Suspense>
  );
}
