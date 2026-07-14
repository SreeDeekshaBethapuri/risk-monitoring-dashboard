/** Shared layout/behavior constants for the Signal Explorer. Centralized
 * here (rather than scattered as inline numbers through JSX/components)
 * per the component's own internal convention — CSS-facing sizing
 * still lives in patient-detail.css's --se-* custom properties;
 * these are the SVG/geometry-space constants those components need in
 * JS to compute coordinates. */

export const MAX_VISIBLE_LANES = 6;

/** Shared SVG viewBox width for every lane — all lanes must render at
 * an identical width so one hover/drag x-coordinate (computed once at
 * the SignalLaneStack level) maps correctly onto every lane's own
 * coordinate space. */
export const LANE_VIEWBOX_WIDTH = 640;
export const LANE_VIEWBOX_HEIGHT = 108;
export const LANE_PAD_X = 10;
export const LANE_PAD_Y = 10;
export const LANE_PLOT_WIDTH = LANE_VIEWBOX_WIDTH - LANE_PAD_X * 2;

export const SYMPTOM_FIXED_DOMAIN = { min: 1, max: 5 };
export const BEHAVIORAL_FIXED_DOMAIN = { min: 0, max: 1 };

/** A point count at/below this is treated as "sparse" — shown with a
 * caption plus emphasized markers rather than a plain thin line. */
export const SPARSE_POINT_THRESHOLD = 2;

/** Multiplier on a lane's own median inter-point gap beyond which two
 * consecutive points are NOT connected by a line (see
 * chartMath.splitIntoSegments). */
export const GAP_SPLIT_FACTOR = 4;

/** Minimum accidental-drag distance (in CSS pixels, measured against
 * the plot wrapper's rendered width) before a pointerdown+pointermove
 * is treated as an intentional zoom-drag rather than a click/tap. */
export const MIN_DRAG_PX = 8;

export const DEFAULT_ANCHOR_PRE_HOURS = 48;
export const DEFAULT_ANCHOR_POST_HOURS = 12;
