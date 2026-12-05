import { Tooltip } from "../../ui";
import { TruncatedText } from "../../ui/TruncatedText";
import { useT } from "../../i18n";
import { formatTokens } from "../../voiceprint";
import type { ContextReport } from "../../lib/types";
import { cn } from "../../lib/utils";
import { COLUMN } from "./column";
import type { WaveSubject } from "./ContextCard";

/** How full the budget is, 0 to 100 (an empty or unknown budget is empty). */
export function fillPercent(used: number, budget: number): number {
  if (!(budget > 0) || !(used > 0)) return 0;
  return Math.min(100, Math.max(1, Math.round((used / budget) * 100)));
}

/**
 * One calm line over the question box: the model, which meetings are in scope, and a small token meter.
 * The full account of what the next answer will see is the context card in the library panel; the meter is
 * the way to it (it shows, scrolls to and briefly highlights that card).
 */
export function ContextStrip({
  report,
  subject,
  estimating,
  failed,
  model,
  scope,
  onReveal,
}: {
  report: ContextReport | null;
  subject: WaveSubject;
  estimating: boolean;
  failed: boolean;
  /** The model this chat runs on, as the question box names it. */
  model: string;
  /** Which meetings are in scope ("All meetings"). */
  scope: string;
  /** Show the context card in the library panel. */
  onReveal: () => void;
}) {
  const t = useT("chatContext");
  const heading = t(`heading.${subject}`);
  const numbers = report
    ? t(report.estimate ? "numbersEstimate" : "numbers", { used: formatTokens(report.used), budget: formatTokens(report.budget) })
    : estimating
      ? t("estimating")
      : failed
        ? t("noEstimate")
        : t("nothingYet");
  const percent = report ? fillPercent(report.used, report.budget) : 0;
  const help = t(report?.estimate ? "strip.helpEstimate" : "strip.help");
  return (
    <section aria-label={t("section")} className="pb-1.5" data-context-strip>
      <div className={cn(COLUMN, "flex items-center gap-2")}>
        <div className="ui-meta flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
          <TruncatedText text={model} className="min-w-0 shrink" />
          <span aria-hidden="true" className="h-[3px] w-[3px] shrink-0 rounded-full bg-muted-foreground/60" />
          <TruncatedText text={scope} className="min-w-0 shrink-0 max-w-[45%]" />
        </div>
        <Tooltip content={help}>
          <button
            type="button"
            onClick={onReveal}
            aria-label={t("strip.label", { heading, numbers })}
            className="ui-meta inline-flex h-6 shrink-0 items-center gap-2 rounded-md px-1.5 text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground ui-focus ui-focus-sm"
          >
            {report ? (
              <>
                <span className="tabular-nums" data-strip-tokens>
                  {t("strip.tokens", { used: formatTokens(report.used), budget: formatTokens(report.budget) })}
                </span>
                <span aria-hidden="true" className="relative h-1 w-14 overflow-hidden rounded-full bg-border" data-strip-bar>
                  <span
                    className="absolute inset-y-0 left-0 rounded-full bg-foreground/60 transition-[width] duration-[250ms] ease-out motion-reduce:transition-none"
                    style={{ width: `${percent}%` }}
                    data-strip-fill={percent}
                  />
                </span>
              </>
            ) : (
              <span>{numbers}</span>
            )}
          </button>
        </Tooltip>
      </div>
    </section>
  );
}
