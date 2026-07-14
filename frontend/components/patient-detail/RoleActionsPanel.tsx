import type { RoleAction } from "@/types/dashboard";

interface RoleActionsPanelProps {
  title: string;
  description: string;
  actions: RoleAction[];
}

// All actions here are enabled:false from the backend today (see
// backend/app/services/patient_detail_service.py ROLE_ACTIONS) — this
// renders them as disabled buttons with their reason as a tooltip,
// never as broken/silently-failing buttons.
export function RoleActionsPanel({ title, description, actions }: RoleActionsPanelProps) {
  return (
    <div className="placeholder-panel">
      <div className="placeholder-panel-title">{title}</div>
      <div>{description}</div>
      {actions.length > 0 && (
        <div className="role-actions-row">
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              className="view-btn"
              disabled={!action.enabled}
              title={action.reason ?? undefined}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
