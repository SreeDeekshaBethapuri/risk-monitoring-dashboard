import Link from "next/link";

import type { PatientLandingRow } from "@/types/dashboard";

interface RoleActionCellProps {
  patient: PatientLandingRow;
}

// Which buttons render is driven entirely by the `actions` flags the
// backend already computed for the current role — not re-derived from
// role here — so this stays correct if the role/action mapping changes
// server-side.
export function RoleActionCell({ patient }: RoleActionCellProps) {
  const { actions } = patient;

  return (
    <td className="domain-action-start">
      <div className="action-buttons">
        {actions.can_view_details && (
          // prefetch={false}: /patients/[id] doesn't exist yet, so Next's
          // default hover/viewport prefetch would 404 in the console for
          // every row on every page load.
          <Link
            href={`/patients/${patient.patient_device_id}`}
            className="view-btn"
            prefetch={false}
          >
            View details ↗
          </Link>
        )}
        {actions.can_open_signal_explorer && (
          <button type="button" className="view-btn" disabled title="Not implemented yet">
            Signal Explorer
          </button>
        )}
        {actions.can_view_data_status && (
          <button type="button" className="view-btn" disabled title="Not implemented yet">
            Data Status
          </button>
        )}
      </div>
    </td>
  );
}
