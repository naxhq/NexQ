import { useEffect, useState } from "react";
import { useStreamStore, type StreamPhase } from "../stores/streamStore";
import { useAgentStore } from "../stores/agentStore";
import { actionNameForMode } from "../lib/actionNames";
import { useAIActionsStore } from "../stores/aiActionsStore";
import { formatDuration, linesLabel } from "./responseFormat";
import { useT } from "../i18n";
import { TruncatedText } from "../ui/TruncatedText";

const PHASE_KEYS: Record<Exclude<StreamPhase, "idle">, string> = {
  sending: "responseProgress.phase.sending",
  waiting: "responseProgress.phase.waiting",
  thinking: "responseProgress.phase.thinking",
  writing: "responseProgress.phase.writing",
};

/** Elapsed ms since `start`, ticking every 100 ms while `running`. */
function useElapsed(start: number | null, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [running, start]);
  return start === null ? 0 : now - start;
}

/**
 * The calm status line above an answer in progress: action, phase, a live
 * timer, and what was sent (model, provider, scope, transcript lines).
 */
export function ResponseProgress() {
  const t = useT("overlay");
  const phase = useStreamStore((s) => s.phase);
  const mode = useStreamStore((s) => s.currentMode);
  const startedAt = useStreamStore((s) => s.requestStartedAt);
  const meta = useStreamStore((s) => s.streamMeta);
  const actions = useAIActionsStore((s) => s.configs.actions);
  const asked = useStreamStore((s) => s.requestSources);
  // An answer with a pill on waits for the with-sources session while it starts
  // (the Fast one, or the Deep one a Recap uses).
  const sourcesStarting = useAgentStore((s) =>
    Object.values(s.sessions).some((x) => x.with_sources && x.scope === "live" && x.state === "starting"),
  );
  const running = phase !== "idle";
  const elapsed = useElapsed(startedAt, running);

  if (!running) return null;

  const loadingSources =
    !!asked && (asked.library || asked.tools) && sourcesStarting && (phase === "sending" || phase === "waiting");
  const phaseText = loadingSources ? t("responseProgress.loadingSources") : t(PHASE_KEYS[phase]);
  const label = mode ? actionNameForMode(actions, mode, t) : t("responseProgress.answer");
  const details = meta
    ? [
        [meta.model, meta.provider].filter(Boolean).join(" · "),
        meta.scopeLabel,
        linesLabel(meta.newLines, meta.sessionKey),
      ].filter((d): d is string => !!d)
    : [];

  return (
    <div className="space-y-0.5" role="status" aria-live="polite" aria-label={t("responseProgress.statusLabel", { label, phase: phaseText })}>
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 shrink-0 rounded-full bg-primary ${phase === "writing" ? "opacity-80" : "progress-breathe"}`}
        />
        <span className="text-meta font-semibold text-primary">{label}</span>
        <TruncatedText text={phaseText} className="progress-phase-enter min-w-0 text-xs text-foreground/65" key={phaseText} />
        <span className="ml-auto shrink-0 font-mono text-meta tabular-nums text-muted-foreground/55" aria-hidden="true">
          {formatDuration(elapsed)}
        </span>
      </div>
      {details.length > 0 && (
        <p className="progress-phase-enter pl-3.5 text-meta leading-snug text-muted-foreground/50">
          {details.join(" · ")}
        </p>
      )}
    </div>
  );
}
