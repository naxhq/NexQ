import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useT } from "../i18n";
import { ASSIST_TIMING, useAIActionsStore } from "../stores/aiActionsStore";
import { HelpTip, Popover, Switch, Tooltip, TruncatedText } from "../ui";

export function AssistTimingMenu() {
  const t = useT("overlay");
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const label = t("assistTiming.menu");
  return (
    <>
      <Tooltip content={label}>
        <button type="button" ref={anchor} aria-label={label} aria-expanded={open}
          aria-haspopup="dialog" onClick={() => setOpen((current) => !current)}
          className="ui-focus rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground aria-expanded:bg-accent">
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </Tooltip>
      <Popover open={open} anchorRef={anchor} label={label} onClose={() => setOpen(false)}
        className="w-[22rem] p-3">
        <AssistTiming />
      </Popover>
    </>
  );
}

function AssistTiming() {
  const t = useT("overlay");
  const ai = useT("settings-ai");
  const defaults = useAIActionsStore((s) => s.configs.globalDefaults);
  const update = useAIActionsStore((s) => s.updateGlobalDefaults);
  const autoLabel = ai("behavior.autoAnswer.label");
  return (
    <div className="grid grid-cols-2 items-center gap-x-4 gap-y-2">
      <div className="ui-meta col-span-2 flex items-center gap-1.5 font-medium">
        <Switch checked={defaults.autoTrigger} disabled={!defaults.questionDetection} aria-label={autoLabel}
          onChange={(autoTrigger) => update({ autoTrigger })} />
        {autoLabel}
        <HelpTip label={autoLabel} body={defaults.questionDetection
          ? ai("behavior.autoAnswer.help") : ai("behavior.autoAnswer.disabledReason")} />
      </div>
      {(["gigaamSilenceMs", "autoAnswerDelayMs"] as const).map((key) => {
        const { min, max, step } = ASSIST_TIMING[key];
        const label = t(`assistTiming.${key}`);
        const value = t("assistTiming.value", { ms: defaults[key] });
        return (
          <div key={key} className="flex min-w-0 flex-col gap-0.5">
            <div className="ui-meta flex items-center gap-1">
              <TruncatedText text={label} className="min-w-0" />
              <HelpTip label={label} body={t(`assistTiming.${key}Help`)} />
              <span className="ml-auto shrink-0 font-medium tabular-nums text-primary">{value}</span>
            </div>
            <input type="range" aria-label={label} aria-valuetext={value} min={min} max={max} step={step}
              value={defaults[key]} onChange={(e) => update({ [key]: e.currentTarget.valueAsNumber })}
              className="ui-focus h-4 w-full min-w-0 cursor-pointer accent-primary" />
          </div>
        );
      })}
    </div>
  );
}
