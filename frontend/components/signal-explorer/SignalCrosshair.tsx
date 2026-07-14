"use client";

interface SignalCrosshairProps {
  x: number | null;
  height: number;
  /** Renders a stronger, labeled line for anchor-mode's T=0 instead of
   * the plain hover crosshair. */
  variant?: "hover" | "anchor";
}

/** One vertical line within a single lane's SVG. SignalLaneStack
 * renders one of these per visible lane at the same x so the crosshair
 * (or the anchor T=0 marker) reads as a single line spanning the
 * whole stack even though each lane is a separate <svg>. */
export function SignalCrosshair({ x, height, variant = "hover" }: SignalCrosshairProps) {
  if (x == null) return null;
  if (variant === "anchor") {
    return (
      <line
        x1={x}
        y1={0}
        x2={x}
        y2={height}
        stroke="var(--rmd-blue)"
        strokeWidth={2}
        strokeDasharray="2,3"
        pointerEvents="none"
      />
    );
  }
  return (
    <line x1={x} y1={0} x2={x} y2={height} stroke="var(--rmd-border2)" strokeWidth={1} pointerEvents="none" />
  );
}
