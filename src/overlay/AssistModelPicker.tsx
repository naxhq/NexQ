import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Cpu, RefreshCw, TriangleAlert } from "lucide-react";
import { useT } from "../i18n";
import {
  cliEffectiveEffort, cliEffortLabel, cliTierLabel, effortForNewModel, isCliAgent, liveModel,
  modelOptionLabel, OPENCODE_ENV_KEY_NOTE,
} from "../lib/cliAgents";
import { Tooltip, TruncatedText } from "../ui";
import type { ClaudeModelInfo, CliAgentKind } from "../lib/types";
import { useAgentStore } from "../stores/agentStore";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { Popover } from "../ui/Popover";
import { CHIP_BASE, CHIP_OFF, CHIP_OPEN } from "./chipStyles";

export function AssistModelPicker({ meetingId }: { meetingId: string }) {
  const kind = useConfigStore((s) => s.llmProvider);
  useEffect(() => {
    const choice = useMeetingStore.getState().assistModel;
    if (choice && (choice.provider !== kind || choice.meetingId !== meetingId)) {
      useMeetingStore.setState({ assistModel: null });
    }
  }, [kind, meetingId]);
  return isCliAgent(kind) ? <Picker key={meetingId + kind} kind={kind} meetingId={meetingId} /> : null;
}

const option = "rounded-md py-1.5 hover:bg-accent/60 aria-pressed:bg-primary/15 aria-pressed:text-primary focus-visible:ring-1 focus-visible:ring-primary";

function Picker({ kind, meetingId }: { kind: CliAgentKind; meetingId: string }) {
  const t = useT("models");
  const anchor = useRef<HTMLButtonElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const config = useConfigStore((s) => s.cliAgentConfigs?.[kind]);
  const models = useConfigStore((s) => s.cliAgentModels?.[kind]);
  const refreshing = useAgentStore((s) => s.modelsRefreshing[kind]);
  const refreshFailed = useAgentStore((s) => !!s.modelsErrors[kind]);
  const choice = useMeetingStore((s) => s.assistModel);
  const tier = "fast_model";
  const { selected, effort, model, levels, pin, unavailable } = liveModel(kind, tier, config, models, choice?.meetingId === meetingId ? choice : null);
  const effective = cliEffectiveEffort(kind, model, effort ?? "");
  const label = unavailable ? selected : cliTierLabel(kind, selected, effort ?? "", models);
  const title = t("assist.title");
  const Icon = unavailable ? TriangleAlert : Cpu;
  useEffect(() => {
    if (open) current.current?.scrollIntoView?.({ block: "nearest" });
  }, [open, models]);

  function choose(entry?: ClaudeModelInfo, level?: string) {
    if (useMeetingStore.getState().activeMeeting?.id !== meetingId || useConfigStore.getState().llmProvider !== kind) return;
    useMeetingStore.setState({
      assistModel: entry ? {
        meetingId, provider: kind, selected: entry.value, pinnedRevision: entry.resolved_model,
        effort: level ?? effortForNewModel(kind, entry, effective ?? "") ?? "",
      } : null,
    });
  }

  return (
    <>
      <button
        ref={anchor} type="button" aria-haspopup="dialog" aria-expanded={open}
        aria-label={`${title} · ${label}`}
        className={`${CHIP_BASE} max-w-[13rem] min-w-0 ${open ? CHIP_OPEN : CHIP_OFF} ${unavailable ? "text-warning" : pin ? "text-primary" : ""}`}
        onClick={() => setOpen(!open)}
      >
        <Icon className="size-3 shrink-0" />
        <TruncatedText className="min-w-0" text={label} tip={open ? undefined : title} />
        <ChevronDown className="size-3 shrink-0" />
      </button>
      <Popover open={open} anchorRef={anchor} onClose={() => setOpen(false)} label={title} className="flex w-80 flex-col p-3">
        <div className="flex min-h-0 flex-col gap-1.5" onKeyDown={(e) => e.stopPropagation()}>
          <div className="flex shrink-0 items-center gap-2">
            <span className="mr-auto text-xs font-semibold">{title}</span>
            <Tooltip content={t("assist.refresh")}>
            <button type="button" className="rounded p-1 hover:bg-accent" aria-label={t("assist.refresh")}
              disabled={refreshing} onClick={() => void useAgentStore.getState().refreshModels(kind)}>
              <RefreshCw className={`size-3 ${refreshing ? "animate-spin" : ""}`} />
            </button>
            </Tooltip>
            <button type="button" className="text-meta text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
              disabled={!pin} onClick={() => choose()}>{t("app:cli.defaultModel")}</button>
          </div>
          <p className="shrink-0 text-meta leading-snug text-muted-foreground">{t("assist.hint")}</p>
          {refreshFailed && !refreshing && <p role="status" className="text-xs text-warning">{t("app:modelPicker.listFailed")}</p>}
          {unavailable && <p role="alert" className="text-xs text-warning">{t("assist.unavailable")}</p>}
          {model && !unavailable && levels.length > 0 && (
            <div role="group" aria-label={t("assist.reasoning")} className="shrink-0 space-y-1 border-y border-border/60 py-1.5">
              <div className="text-meta font-medium">{t("assist.reasoning")}</div>
              <div className="grid grid-cols-3 gap-1">
                {levels.map((level) => (
                  <button type="button" key={level} className={`${option} text-meta`} aria-pressed={level === effective}
                    onClick={() => choose(model, level)}>{cliEffortLabel(level)}</button>
                ))}
              </div>
            </div>
          )}
          <div className="min-h-14 max-h-36 overflow-y-auto overscroll-contain" role="group" aria-label={t("app:modelField.model")}>
            {!models?.length && <p className="text-xs text-muted-foreground">{t("assist.empty")}</p>}
            {models?.map((entry) => {
              const active = entry === model && !unavailable;
              const metered = kind === "opencode_cli" && entry.description === OPENCODE_ENV_KEY_NOTE;
              return (
                <button key={entry.value} type="button" aria-pressed={active} ref={active ? current : null}
                  disabled={metered}
                  className={`${option} flex w-full items-center justify-between gap-1 px-2 text-left text-xs disabled:opacity-50`}
                  onClick={() => choose(entry)}>
                  <TruncatedText className="min-w-0" text={modelOptionLabel(entry)} tip={metered ? entry.description : undefined} />
                  {active && <Check className="size-3 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      </Popover>
    </>
  );
}
