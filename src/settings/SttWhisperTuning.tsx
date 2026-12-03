// Rows shared by the STT tab's cards (a slider, a switch, the "Advanced" toggle) and the sliders
// that belong to no one provider card: how long a pause starts a new transcript line (every
// engine) and the Whisper.cpp dual-pass timings.

import type { ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import { formatNumber, useT } from "../i18n";
import { SettingRow, Switch, Tooltip, type HelpContent } from "../ui";
import { SettingsSection } from "./SettingsSection";

/** One on/off setting with its help. */
export function ToggleRow({
  label,
  description,
  help,
  checked,
  onChange,
}: {
  label: string;
  description?: ReactNode;
  help: HelpContent;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <SettingRow label={label} description={description} help={help}>
      <Switch checked={checked} onChange={onChange} aria-label={label} />
    </SettingRow>
  );
}

/** The full-width "Advanced Settings" bar of a provider card. */
export function AdvancedToggle({ label, help, open, onToggle }: { label: string; help: string; open: boolean; onToggle: () => void }) {
  return (
    <Tooltip content={help}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="ui-body ui-focus ui-r-md flex w-full items-center justify-between rounded-md px-1 py-1 text-left text-muted-foreground outline-none transition-colors hover:text-foreground"
      >
        <span className="font-medium">{label}</span>
        {open ? <ChevronUp className="h-3.5 w-3.5" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />}
      </button>
    </Tooltip>
  );
}

/** One slider with its label, current value, end labels and help. */
export function SliderRow({
  label,
  description,
  help,
  value,
  display,
  min,
  max,
  step,
  lowLabel,
  highLabel,
  onChange,
}: {
  label: string;
  description?: ReactNode;
  help: HelpContent;
  value: number;
  /** The value as words ("1.5s"): shown beside the slider and read by screen readers. */
  display: string;
  min: number;
  max: number;
  step: number;
  lowLabel?: string;
  highLabel?: string;
  onChange: (value: number) => void;
}) {
  return (
    <SettingRow layout="stacked" label={label} description={description} help={help}>
      {({ controlId, describedBy }) => (
        <div>
          <div className="flex items-center gap-3">
            <input
              id={controlId}
              aria-describedby={describedBy}
              aria-valuetext={display}
              type="range"
              min={min}
              max={max}
              step={step}
              value={value}
              onChange={(e) => onChange(parseFloat(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-primary"
            />
            <span className="min-w-[4rem] text-right text-xs font-mono text-primary tabular-nums">{display}</span>
          </div>
          {(lowLabel || highLabel) && (
            <div className="mt-1.5 flex justify-between text-meta text-muted-foreground/70">
              <span>{lowLabel}</span>
              <span>{highLabel}</span>
            </div>
          )}
        </div>
      )}
    </SettingRow>
  );
}

const oneDecimal = (n: number) => formatNumber(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Start a new transcript line after this much silence. Applies to every engine. */
export function PauseThresholdSetting() {
  const t = useT("settings-stt");
  const pauseThresholdMs = useConfigStore((s) => s.pauseThresholdMs);
  const setPauseThresholdMs = useConfigStore((s) => s.setPauseThresholdMs);

  return (
    <SettingsSection>
      <SliderRow
        label={t("pause.label")}
        description={t("pause.description")}
        help={{ body: t("pause.help"), defaultValue: t("pause.default") }}
        value={pauseThresholdMs}
        display={t("pause.seconds", { value: oneDecimal(pauseThresholdMs / 1000) })}
        min={500}
        max={5000}
        step={100}
        lowLabel={t("pause.short")}
        highLabel={t("pause.long")}
        onChange={(v) => setPauseThresholdMs(Math.round(v))}
      />
    </SettingsSection>
  );
}

/** Whisper.cpp: a fast pass shows words at once, a correction pass refines them. */
export function DualPassSettings() {
  const t = useT("settings-stt");
  const dualPass = useConfigStore((s) => s.whisperDualPass);
  const setDualPass = useConfigStore((s) => s.setWhisperDualPass);

  const update = (key: keyof typeof dualPass, value: number) => {
    setDualPass({ ...dualPass, [key]: value });
  };
  const secs = (n: number) => t("dualPass.seconds", { value: oneDecimal(n) });

  return (
    <SettingsSection title={t("dualPass.title")} description={t("dualPass.description")}>
      <SliderRow
        label={t("dualPass.fast.label")}
        description={t("dualPass.fast.description")}
        help={{ term: "latency", body: t("dualPass.fast.help"), defaultValue: t("dualPass.fast.default") }}
        value={dualPass.shortChunkSecs}
        display={secs(dualPass.shortChunkSecs)}
        min={0.5}
        max={3.0}
        step={0.1}
        onChange={(v) => update("shortChunkSecs", v)}
      />
      <SliderRow
        label={t("dualPass.correction.label")}
        description={t("dualPass.correction.description")}
        help={{ body: t("dualPass.correction.help"), defaultValue: t("dualPass.correction.default") }}
        value={dualPass.longChunkSecs}
        display={secs(dualPass.longChunkSecs)}
        min={2.0}
        max={8.0}
        step={0.5}
        onChange={(v) => update("longChunkSecs", v)}
      />
      <SliderRow
        label={t("dualPass.pause.label")}
        description={t("dualPass.pause.description")}
        help={{ body: t("dualPass.pause.help"), defaultValue: t("dualPass.pause.default") }}
        value={dualPass.pauseSecs}
        display={secs(dualPass.pauseSecs)}
        min={0.5}
        max={3.0}
        step={0.1}
        onChange={(v) => update("pauseSecs", v)}
      />
    </SettingsSection>
  );
}
