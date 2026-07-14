import Link from "next/link";

import type { PatientLandingRow, Role, WindowKey } from "@/types/dashboard";

interface RoleActionCellProps {
  patient: PatientLandingRow;
  role: Role;
  windowKey: WindowKey;
}

// Which buttons render is driven entirely by the `actions` flags the
// backend already computed for the current role — not re-derived from
// role here — so this stays correct if the role/action mapping changes
// server-side.
export function RoleActionCell({ patient, role, windowKey }: RoleActionCellProps) {
  const { actions } = patient;

  return (
    <td className="domain-action-start">
      <div className="action-buttons">
        {actions.can_view_details && (
          // prefetch={false}: the detail page fetches its own data client-side
          // on mount, so prefetching the route shell buys nothing here.
          <Link
            href={`/patients/${patient.patient_device_id}?role=${role}&window=${windowKey}`}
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
