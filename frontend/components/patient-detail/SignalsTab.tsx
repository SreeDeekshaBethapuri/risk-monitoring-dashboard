"use client";

import { SignalExplorer } from "@/components/signal-explorer/SignalExplorer";
import type { PatientDetailWindowKey, SourceFilter } from "@/types/dashboard";

interface SignalsTabProps {
  patientDeviceId: string;
  windowKey: PatientDetailWindowKey;
  windowLabel: string | null;
  /** The page's single global source control (PatientDetailControlBar,
   * owned by PatientDetailPageClient) — passed straight through. The
   * explorer treats this as a selector *visibility* filter only; it
   * does not clear selections, refetch, or otherwise react to it
   * beyond narrowing which groups the right-hand panel shows. See
   * SignalExplorer.tsx. */
  source: SourceFilter;
}

// Thin wrapper around the Signal Explorer — kept as its own file
// (rather than inlining SignalExplorer directly into
// PatientDetailPageClient) so routing/tab wiring there is untouched:
// PatientDetailPageClient still only knows about a "signals" tab
// rendering <SignalsTab patientDeviceId windowKey windowLabel source />.
// The parent's patient-relative window remains the explorer's initial
// range; the explorer may depart into its own absolute/anchor-relative
// subrange internally (drag-zoom, symptom anchor) without that flowing
// back up here.
export function SignalsTab({ patientDeviceId, windowKey, windowLabel, source }: SignalsTabProps) {
  return (
    <SignalExplorer
      patientDeviceId={patientDeviceId}
      parentWindowKey={windowKey}
      parentWindowLabel={windowLabel}
      source={source}
    />
  );
}
