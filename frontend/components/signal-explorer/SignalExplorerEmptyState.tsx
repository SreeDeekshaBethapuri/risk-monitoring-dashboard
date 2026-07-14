"use client";

/** Shown when no signals are selected yet (the default state — no
 * signal is pre-selected). Deliberately calls out all four groups so
 * the empty state doesn't read as "VitalStream-only," which is what
 * the old Signals tab implied by defaulting its source pill to
 * VitalStream. */
export function SignalExplorerEmptyState() {
  return (
    <div className="signal-empty-state">
      <div className="signal-empty-title">Select signals to compare</div>
      <p>
        Choose any combination of VitalStream vitals, Fitbit activity, symptom severity, and
        behavioral signals from the panel on the right to explore raw or aggregated telemetry side
        by side — up to 6 at once.
      </p>
    </div>
  );
}
