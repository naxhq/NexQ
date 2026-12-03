// The Groq Whisper settings card of the STT tab: presets, model, batch length and the advanced
// options. The Vocabulary is added after the extra prompt (see GroqExtraPrompt).

import { useState } from "react";
import { Settings2 } from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import { formatNumber, useT } from "../i18n";
import { Segmented, SettingRow } from "../ui";
import type { GroqConfig } from "../lib/types";
import { SettingsSection } from "./SettingsSection";
import { GroqExtraPrompt } from "./GroqExtraPrompt";
import { AdvancedToggle, SliderRow, ToggleRow } from "./SttWhisperTuning";

// ── Groq models and presets (names and descriptions are in the catalog: groq.model.*, groq.presets.<id>) ──

interface GroqModelInfo {
  id: "whisper-large-v3" | "whisper-large-v3-turbo";
  costPerHour: number;
  speedFactor: string;
}

const GROQ_MODELS: GroqModelInfo[] = [
  { id: "whisper-large-v3", costPerHour: 0.111, speedFactor: "189x" },
  { id: "whisper-large-v3-turbo", costPerHour: 0.04, speedFactor: "216x" },
];

type GroqPresetId = "default" | "low_latency" | "high_accuracy" | "verbose";

interface GroqPreset {
  id: GroqPresetId;
  config: GroqConfig;
}

const GROQ_PRESETS: GroqPreset[] = [
  {
    id: "default",
    config: {
      model: "whisper-large-v3-turbo",
      language: "en",
      temperature: 0,
      response_format: "json",
      timestamp_granularities: [],
      prompt: "",
      segment_duration_secs: 5.0,
    },
  },
  {
    id: "low_latency",
    config: {
      model: "whisper-large-v3-turbo",
      language: "en",
      temperature: 0,
      response_format: "json",
      timestamp_granularities: [],
      prompt: "",
      segment_duration_secs: 3.0,
    },
  },
  {
    id: "high_accuracy",
    config: {
      model: "whisper-large-v3",
      language: "en",
      temperature: 0,
      response_format: "json",
      timestamp_granularities: [],
      prompt: "",
      segment_duration_secs: 8.0,
    },
  },
  {
    id: "verbose",
    config: {
      model: "whisper-large-v3-turbo",
      language: "en",
      temperature: 0,
      response_format: "verbose_json",
      timestamp_granularities: ["segment", "word"],
      prompt: "",
      segment_duration_secs: 5.0,
    },
  },
];

export function groqConfigMatchesPreset(config: GroqConfig, preset: GroqConfig): boolean {
  return (
    config.model === preset.model &&
    config.temperature === preset.temperature &&
    config.response_format === preset.response_format &&
    config.segment_duration_secs === preset.segment_duration_secs &&
    JSON.stringify(config.timestamp_granularities) === JSON.stringify(preset.timestamp_granularities)
    // prompt excluded from preset matching — user-specific
  );
}

const FORMATS = ["json", "verbose_json", "text"] as const;

export function GroqAdvancedSettings() {
  const t = useT("settings-stt");
  const groqConfig = useConfigStore((s) => s.groqConfig);
  const setGroqConfig = useConfigStore((s) => s.setGroqConfig);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const activePresetId = GROQ_PRESETS.find((p) => groqConfigMatchesPreset(groqConfig, p.config))?.id ?? "custom";

  const applyPreset = (preset: GroqPreset) => {
    setGroqConfig({ ...preset.config, prompt: groqConfig.prompt });
  };

  const updateField = <K extends keyof GroqConfig>(key: K, value: GroqConfig[K]) => {
    setGroqConfig({ ...groqConfig, [key]: value });
  };

  const secs = groqConfig.segment_duration_secs;
  const oneDecimal = (n: number) => formatNumber(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const activeModel = GROQ_MODELS.find((m) => m.id === groqConfig.model);

  const presetChip =
    activePresetId === "custom" ? (
      <span className="rounded border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-meta font-semibold uppercase tracking-wide text-warning">
        {t("groq.custom")}
      </span>
    ) : (
      <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-meta font-semibold uppercase tracking-wide text-primary">
        {t(`groq.presets.${activePresetId}.label`)}
      </span>
    );

  return (
    <SettingsSection
      title={t("groq.title")}
      action={
        <span className="flex items-center gap-1.5">
          <Settings2 className="h-3.5 w-3.5 text-primary" aria-hidden />
          {presetChip}
        </span>
      }
    >
      <SettingRow
        layout="stacked"
        label={t("groq.preset.label")}
        description={activePresetId === "custom" ? t("groq.preset.custom") : t(`groq.presets.${activePresetId}.description`)}
        help={{ body: t("groq.preset.help"), defaultValue: t("groq.preset.default") }}
      >
        <Segmented
          label={t("groq.preset.label")}
          value={activePresetId === "custom" ? "" : activePresetId}
          onChange={(id) => {
            const preset = GROQ_PRESETS.find((p) => p.id === id);
            if (preset) applyPreset(preset);
          }}
          options={GROQ_PRESETS.map((p) => ({ value: p.id as string, label: t(`groq.presets.${p.id}.label`) }))}
          className="max-w-full flex-wrap"
        />
      </SettingRow>

      <SettingRow
        layout="stacked"
        label={t("groq.model.label")}
        description={
          activeModel
            ? t("groq.model.cost", {
                description: t(`groq.model.${activeModel.id}.description`),
                cost: formatNumber(activeModel.costPerHour, { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
                speed: activeModel.speedFactor,
              })
            : undefined
        }
        help={{ body: t("groq.model.help"), defaultValue: t("groq.model.default") }}
      >
        <Segmented
          label={t("groq.model.label")}
          value={groqConfig.model}
          onChange={(id) => updateField("model", id)}
          options={GROQ_MODELS.map((m) => ({ value: m.id as string, label: t(`groq.model.${m.id}.label`) }))}
          className="max-w-full flex-wrap"
        />
      </SettingRow>

      <SliderRow
        label={t("groq.batch.label")}
        description={t("groq.batch.description", { secs: oneDecimal(secs), min: secs + 1, max: secs + 2 })}
        help={{ term: "latency", body: t("groq.batch.help"), defaultValue: t("groq.batch.default") }}
        value={secs}
        display={t("groq.batch.seconds", { value: oneDecimal(secs) })}
        min={2}
        max={15}
        step={0.5}
        lowLabel={t("groq.batch.fast")}
        highLabel={t("groq.batch.slow")}
        onChange={(v) => updateField("segment_duration_secs", v)}
      />

      <AdvancedToggle
        label={t("groq.advanced.show")}
        help={t("groq.advanced.help")}
        open={showAdvanced}
        onToggle={() => setShowAdvanced(!showAdvanced)}
      />

      {showAdvanced && (
        <>
          <SliderRow
            label={t("groq.temperature.label")}
            description={t("groq.temperature.description")}
            help={{ body: t("groq.temperature.help"), defaultValue: t("groq.temperature.default") }}
            value={groqConfig.temperature}
            display={oneDecimal(groqConfig.temperature)}
            min={0}
            max={1}
            step={0.1}
            lowLabel={t("groq.temperature.low")}
            highLabel={t("groq.temperature.high")}
            onChange={(v) => updateField("temperature", v)}
          />

          <SettingRow
            layout="stacked"
            label={t("groq.format.label")}
            description={
              groqConfig.response_format === "verbose_json"
                ? t("groq.format.descriptionVerbose")
                : groqConfig.response_format === "text"
                  ? t("groq.format.descriptionText")
                  : t("groq.format.descriptionJson")
            }
            help={{ body: t("groq.format.help"), defaultValue: t("groq.format.default") }}
          >
            <Segmented
              label={t("groq.format.label")}
              value={groqConfig.response_format}
              onChange={(fmt) => {
                // Clear granularities when switching away from verbose_json
                setGroqConfig({
                  ...groqConfig,
                  response_format: fmt,
                  ...(fmt !== "verbose_json" && { timestamp_granularities: [] }),
                });
              }}
              options={FORMATS.map((fmt) => ({ value: fmt, label: t(`groq.format.${fmt}`) }))}
            />
          </SettingRow>

          {/* Timestamp granularities: only for verbose_json */}
          {groqConfig.response_format === "verbose_json" &&
            (["segment", "word"] as const).map((gran) => (
              <ToggleRow
                key={gran}
                label={t(`groq.${gran}.label`)}
                description={t(`groq.${gran}.description`)}
                help={{ body: t(`groq.${gran}.help`), defaultValue: t(`groq.${gran}.default`) }}
                checked={groqConfig.timestamp_granularities.includes(gran)}
                onChange={(v) => {
                  const current = groqConfig.timestamp_granularities;
                  updateField("timestamp_granularities", v ? [...current, gran] : current.filter((g) => g !== gran));
                }}
              />
            ))}

          {/* Extra prompt: the Vocabulary is added after it */}
          <GroqExtraPrompt value={groqConfig.prompt} onChange={(v) => updateField("prompt", v)} />
        </>
      )}
    </SettingsSection>
  );
}
