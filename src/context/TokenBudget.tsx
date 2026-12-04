import { useContextStore } from "../stores/contextStore";
import { AlertTriangle } from "lucide-react";
import { Tooltip } from "../ui";
import i18n, { formatNumber as formatInt, useT } from "../i18n";

export function TokenBudget() {
  const t = useT("context");
  const tokenBudget = useContextStore((s) => s.tokenBudget);

  if (!tokenBudget || tokenBudget.limit === 0) {
    return null;
  }

  const usedTokens = tokenBudget.total;
  const limit = tokenBudget.limit;
  const usagePercent = Math.min((usedTokens / limit) * 100, 100);
  const isWarning = usagePercent > 80;
  const isCritical = usagePercent > 95;

  // Filter out headroom for the visual bar segments
  const visibleSegments = tokenBudget.segments.filter(
    (s) => s.category !== "headroom" && s.tokens > 0
  );

  const borderClass = isCritical
    ? "border-destructive/60"
    : isWarning
      ? "border-warning/60"
      : "border-border/50";

  return (
    <div
      className={`w-full rounded-xl border ${borderClass} bg-secondary/30 p-4`}
    >
      {/* Header row */}
      <div className="mb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground">
            {t("context.budget.title")}
          </span>
          {(isWarning || isCritical) && (
            <AlertTriangle
              className={`h-3.5 w-3.5 ${
                isCritical ? "text-destructive" : "text-warning"
              }`}
            />
          )}
        </div>
        <span className="text-xs tabular-nums text-muted-foreground">
          {t("context.budget.used", {
            used: formatNumber(usedTokens),
            limit: formatNumber(limit),
            percent: formatInt(usagePercent, { maximumFractionDigits: 0 }),
          })}
        </span>
      </div>

      {/* Stacked bar */}
      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-muted/40"
        role="meter"
        aria-label={t("context.budget.meter")}
        aria-valuenow={usedTokens}
        aria-valuemin={0}
        aria-valuemax={limit}
      >
        <div className="flex h-full">
          {visibleSegments.map((segment, i) => {
            const widthPercent = (segment.tokens / limit) * 100;
            if (widthPercent < 0.1) return null;
            return (
              <Tooltip key={`${segment.category}-${i}`} content={t("context.budget.segment", { label: segment.label, tokens: formatNumber(segment.tokens) })}>
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${widthPercent}%`,
                    backgroundColor: segment.color,
                    minWidth: widthPercent > 0 ? "2px" : "0",
                  }}
                />
              </Tooltip>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      {visibleSegments.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-3">
          {visibleSegments.map((segment, i) => (
            <div
              key={`legend-${segment.category}-${i}`}
              className="flex items-center gap-1.5"
            >
              <div
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: segment.color }}
              />
              <span className="text-meta tabular-nums text-muted-foreground">
                {t("context.budget.legend", { label: segment.label, tokens: formatNumber(segment.tokens) })}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const ONE_DECIMAL = { minimumFractionDigits: 1, maximumFractionDigits: 1 };

function formatNumber(n: number): string {
  if (n >= 1_000_000) {
    return i18n.t("context:context.units.million", { value: formatInt(n / 1_000_000, ONE_DECIMAL) });
  }
  if (n >= 1_000) {
    return i18n.t("context:context.units.thousand", { value: formatInt(n / 1_000, ONE_DECIMAL) });
  }
  return formatInt(n, { useGrouping: false });
}
