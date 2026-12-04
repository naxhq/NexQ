import { TruncatedText } from "../ui/TruncatedText";
// Labelled horizontal bars, for a few numbers that are compared (turn lengths, meeting lengths,
// kinds of meeting). The list carries every figure as text, so the bars add shape and nothing is lost
// without them.

export interface BarRow {
  key: string;
  label: string;
  value: number;
  /** What is said about it, next to the bar ("14 s", "6 meetings"). */
  text: string;
  color: string;
  /** The side marker for the row, when color stands for a speaker. */
  marker?: "circle" | "square";
}

export function Bars({ rows, label }: { rows: BarRow[]; label: string }) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  return (
    <ul aria-label={label} className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(5rem,9rem)_1fr_auto] items-center gap-x-3">
          <span className="ui-body inline-flex min-w-0 items-center gap-1.5 text-foreground">
            {r.marker && (
              <svg width={8} height={8} aria-hidden="true" className="shrink-0">
                {r.marker === "circle" ? <circle cx={4} cy={4} r={4} fill={r.color} /> : <rect width={8} height={8} fill={r.color} />}
              </svg>
            )}
            <TruncatedText text={r.label} />
          </span>
          <svg width="100%" height={8} viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true" className="block overflow-hidden rounded-full">
            <rect width={100} height={8} fill="hsl(var(--muted))" />
            {r.value > 0 && max > 0 && <rect width={Math.max(1.5, (r.value / max) * 100)} height={8} fill={r.color} />}
          </svg>
          <span className="ui-body text-right tabular-nums text-foreground">{r.text}</span>
        </li>
      ))}
    </ul>
  );
}
