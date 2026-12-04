import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronRight, FileText, List, Search, Sparkles, Wrench } from "lucide-react";
import type { ChatStep } from "../../lib/types";
import { useT } from "../../i18n";
import { cn } from "../../lib/utils";
import { HelpTip } from "../../ui";
import { TruncatedText } from "../../ui/TruncatedText";
import { formatTokens } from "../../voiceprint";

/** The words of one step, in the person's language (a step is data: its kind, target and counts). */
export function stepLabel(t: ReturnType<typeof useT>, step: ChatStep): string {
  const running = step.status === "running";
  const target = step.target;
  const key = (done: string, doing: string) => `steps.${running ? doing : done}`;
  switch (step.kind) {
    case "search":
      return target ? t(key("search", "searching"), { target }) : t(key("searchAny", "searchingAny"));
    case "list":
      return target ? t(key("listFiltered", "listingFiltered"), { target }) : t(key("list", "listing"));
    case "transcript":
      return target ? t(key("transcript", "readingTranscript"), { target }) : t(key("transcriptAny", "readingTranscriptAny"));
    case "summary":
      return target ? t(key("summary", "readingSummary"), { target }) : t(key("summaryAny", "readingSummaryAny"));
    case "extract":
      return target ? t(key("extract", "readingExtract"), { target }) : t(key("summaryAny", "readingSummaryAny"));
    case "file":
    case "document":
      return target ? t(key("file", "opening"), { target }) : t(key("fileAny", "openingAny"));
    case "rewrite":
      return target ? t(key("rewrite", "rewriting"), { target }) : t(key("rewriteAny", "rewritingAny"));
    default:
      return target ? t(key("tool", "calling"), { target }) : t(key("toolAny", "callingAny"));
  }
}

/** How many came back ("8 results"), when the step has a count. */
function countText(t: ReturnType<typeof useT>, step: ChatStep): string | null {
  if (step.count == null || step.status === "running") return null;
  switch (step.kind) {
    case "search":
      return t("steps.results", { count: step.count });
    case "list":
      return t("steps.meetings", { count: step.count });
    case "rewrite":
      return t("steps.words", { count: step.count });
    default:
      return null;
  }
}

function StepIcon({ kind }: { kind: string }): ReactNode {
  const cls = "h-3.5 w-3.5 shrink-0";
  switch (kind) {
    case "search":
      return <Search className={cls} aria-hidden="true" />;
    case "list":
      return <List className={cls} aria-hidden="true" />;
    case "rewrite":
      return <Sparkles className={cls} aria-hidden="true" />;
    case "transcript":
    case "summary":
    case "extract":
    case "file":
    case "document":
      return <FileText className={cls} aria-hidden="true" />;
    default:
      return <Wrench className={cls} aria-hidden="true" />;
  }
}

/**
 * What the answer did on its own to look further: the searches it ran, the transcripts and files it
 * opened, the tools it called, each with how many results and how much of the model's room it used.
 * Open while the answer is being written, closed once it is saved; the person can open it any time.
 */
export function StepTrace({ steps, live }: { steps: ChatStep[]; live: boolean }) {
  const t = useT("chat");
  const id = useId();
  const [open, setOpen] = useState(live);
  // open while the answer is written; closed again the moment it is finished (the person can open it any time)
  const wasLive = useRef(live);
  useEffect(() => {
    if (wasLive.current && !live) setOpen(false);
    wasLive.current = live;
  }, [live]);
  if (steps.length === 0) return null;
  const tokens = steps.reduce((sum, s) => sum + (s.tokens || 0), 0);
  return (
    <div className="mt-2" data-testid="step-trace" data-help-row>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={id}
          className="ui-meta inline-flex items-center gap-1 rounded text-muted-foreground outline-none transition-colors hover:text-foreground ui-focus ui-focus-sm"
        >
          <ChevronRight className={cn("h-3 w-3 transition-transform motion-reduce:transition-none", open && "rotate-90")} aria-hidden="true" />
          {t("steps.title", { count: steps.length })}
          {tokens > 0 && <span className="text-muted-foreground/80">{t("steps.total", { amount: formatTokens(tokens) })}</span>}
        </button>
        <HelpTip label={t("steps.helpLabel")} body={t("steps.help")} />
      </div>
      {open && (
        <ol id={id} aria-label={t("steps.listLabel")} className="ui-fade-in ui-measure mt-1 space-y-0.5">
          {steps.map((s) => {
            const count = countText(t, s);
            return (
              <li key={s.id} data-step-status={s.status} className={cn("ui-meta flex min-w-0 items-center gap-2", s.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
                <span className={cn(s.status === "running" && "motion-safe:animate-pulse")}>
                  <StepIcon kind={s.kind} />
                </span>
                <TruncatedText text={stepLabel(t, s)} className="min-w-0 flex-1" />
                {s.status === "failed" && <span className="shrink-0">{t("steps.failed")}</span>}
                {s.status === "limit" && <span className="shrink-0">{t("steps.limit")}</span>}
                {count && <span className="shrink-0 tabular-nums">{count}</span>}
                {s.tokens > 0 && s.status !== "running" && <span className="shrink-0 tabular-nums">{t("steps.tokens", { amount: formatTokens(s.tokens) })}</span>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
