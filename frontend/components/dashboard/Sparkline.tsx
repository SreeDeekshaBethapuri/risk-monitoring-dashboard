const SPARKLINE_WIDTH = 278;
const SPARKLINE_HEIGHT = 90;

export function Sparkline({
  values,
  normalMin,
  normalMax,
  baseline,
  color,
  bandColor,
  bandBorderColor,
}: {
  values: number[];
  normalMin: number | null;
  normalMax: number | null;
  baseline: number | null;
  color: string;
  /** Optional — defaults preserve the original blue band exactly, so
   * existing callers (e.g. the landing hover tooltip) are unaffected. */
  bandColor?: string;
  bandBorderColor?: string;
}) {
  if (!values.length) {
    return (
      <div
        style={{
          height: SPARKLINE_HEIGHT,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "var(--rmd-text3)",
          fontSize: 11,
        }}
      >
        No trend data available.
      </div>
    );
  }

  const bounds = [...values, normalMin, normalMax, baseline].filter(
    (v): v is number => v != null
  );
  const min = Math.min(...bounds);
  const max = Math.max(...bounds);
  const range = max - min || 1;
  const fy = (v: number) => SPARKLINE_HEIGHT - ((v - min) / range) * SPARKLINE_HEIGHT;
  const fx = (i: number) =>
    values.length <= 1 ? SPARKLINE_WIDTH / 2 : (i * SPARKLINE_WIDTH) / (values.length - 1);
  const points = values.map((v, i) => `${fx(i)},${fy(v)}`).join(" ");

  return (
    <svg
      width="100%"
      height={SPARKLINE_HEIGHT}
      viewBox={`0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}`}
      preserveAspectRatio="none"
      style={{ display: "block" }}
    >
      {normalMin != null && normalMax != null && (
        <rect
          x={0}
          y={fy(normalMax)}
          width={SPARKLINE_WIDTH}
          height={Math.max(fy(normalMin) - fy(normalMax), 0)}
          fill={bandColor ?? "rgba(37,99,235,.12)"}
          stroke={bandBorderColor ?? "rgba(37,99,235,.3)"}
        />
      )}
      {baseline != null && (
        <line
          x1={0}
          y1={fy(baseline)}
          x2={SPARKLINE_WIDTH}
          y2={fy(baseline)}
          stroke="#94a3b8"
          strokeWidth={1.5}
          strokeDasharray="4,3"
        />
      )}
      <polyline points={points} fill="none" stroke={color} strokeWidth={2} />
      <circle cx={fx(0)} cy={fy(values[0])} r={3} fill={color} />
      <circle cx={fx(values.length - 1)} cy={fy(values[values.length - 1])} r={3} fill={color} />
    </svg>
  );
}
