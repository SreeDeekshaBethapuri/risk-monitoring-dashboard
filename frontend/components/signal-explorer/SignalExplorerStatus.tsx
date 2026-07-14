"use client";

/** Small status indicators shared by SignalExplorer: a subtle overlay
 * for background refetches (never clears already-rendered lanes) and
 * an error banner that reads as a dashboard message, not a stack
 * trace — backend error detail strings are already user-safe (plain
 * validation sentences, see backend/app/services/signal_explorer_service.py),
 * but this component never renders anything beyond that string. */

export function SignalExplorerLoadingOverlay() {
  return (
    <div className="se-loading-overlay" role="status" aria-live="polite">
      <span className="se-loading-spinner" aria-hidden="true" />
      <span>Updating…</span>
    </div>
  );
}

interface SignalExplorerErrorBannerProps {
  message: string;
  /** Inline (stale data still shown beneath) vs. full-page (no data
   * to fall back to yet). */
  inline?: boolean;
}

export function SignalExplorerErrorBanner({ message, inline = false }: SignalExplorerErrorBannerProps) {
  return (
    <div className={inline ? "se-inline-error" : "rmd-state-banner rmd-state-error"} role="alert">
      <p>{inline ? "Couldn't refresh signals." : "Couldn't reach the dashboard API."}</p>
      <p className="rmd-state-detail">{message}</p>
    </div>
  );
}
