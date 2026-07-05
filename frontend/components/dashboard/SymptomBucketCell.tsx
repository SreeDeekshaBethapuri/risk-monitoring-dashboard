import type { SymptomCount, SymptomItem } from "@/types/dashboard";

type Bucket = "severe" | "moderate" | "mild";

const BUCKET_LABEL: Record<Bucket, string> = { severe: "S", moderate: "M", mild: "L" };
const BUCKET_TITLE: Record<Bucket, string> = { severe: "Severe", moderate: "Moderate", mild: "Mild" };

function symptomDisplayName(symptomKey: string): string {
  return symptomKey
    .split("_")
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
    .join(" ");
}

function SymptomBucketBadge({ type, count, items }: { type: Bucket; count: number; items: SymptomItem[] }) {
  return (
    <span className={`symptom-bucket ${type}`}>
      <span className="bucket-label">{BUCKET_LABEL[type]}</span>
      <span className="bucket-count">{count}</span>
      <div className={`bucket-tooltip ${type}`}>
        <div className="bucket-tooltip-title">{BUCKET_TITLE[type]}</div>
        {items.length ? (
          <div className="bucket-tooltip-list">
            {items.map((item) => (
              <div className="bucket-tooltip-row" key={item.symptom_key}>
                <span className="bucket-tooltip-name">{symptomDisplayName(item.symptom_key)}</span>
                <span className={`bucket-tooltip-score ${type}`}>{item.score.toFixed(1)}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="bucket-tooltip-empty">None</div>
        )}
      </div>
    </span>
  );
}

interface SymptomBucketCellProps {
  summary: SymptomCount;
  items: SymptomItem[];
}

export function SymptomBucketCell({ summary, items }: SymptomBucketCellProps) {
  const bySeverity = (type: Bucket) => items.filter((item) => item.severity === type);

  return (
    <td className="metric-cell symptom-cell domain-symptoms-start domain-symptoms-end">
      <div className="cell-wrap">
        <div className="symptom-buckets">
          <SymptomBucketBadge type="severe" count={summary.severe} items={bySeverity("severe")} />
          <SymptomBucketBadge type="moderate" count={summary.moderate} items={bySeverity("moderate")} />
          <SymptomBucketBadge type="mild" count={summary.mild} items={bySeverity("mild")} />
        </div>
      </div>
    </td>
  );
}
