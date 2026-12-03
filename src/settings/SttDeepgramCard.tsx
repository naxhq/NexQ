// The Deepgram settings card of the STT tab: presets, model, formatting switches, endpointing and
// the advanced options. Speakers and keyterms are not set here (one setting for every engine).

import { useState } from "react";
import { Settings2 } from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import { formatNumber, useT } from "../i18n";
import { Segmented, Select, SettingRow } from "../ui";
import type { DeepgramConfig } from "../lib/types";
import { SettingsSection } from "./SettingsSection";
import { KeytermsFromVocabularyRow } from "./KeytermsFromVocabularyRow";
import { SpeakersLinkRow } from "./SpeakersLinkRow";
import { AdvancedToggle, SliderRow, ToggleRow } from "./SttWhisperTuning";

// ── Deepgram models (names are product names; the descriptions are in the catalog) ──

interface DeepgramModelInfo {
  id: string;
  label: string;
  costPerMin: number;
}

export const DEEPGRAM_MODELS: DeepgramModelInfo[] = [
  { id: "nova-3", label: "Nova 3", costPerMin: 0.0059 },
  { id: "flux-general-en", label: "Flux", costPerMin: 0.0077 },
  { id: "flux-general-multi", label: "Flux Multilingual", costPerMin: 0.0078 },
  { id: "nova-2", label: "Nova 2", costPerMin: 0.0043 },
  { id: "nova", label: "Nova", costPerMin: 0.0043 },
  { id: "enhanced", label: "Enhanced", costPerMin: 0.0043 },
  { id: "base", label: "Base", costPerMin: 0.0043 },
  { id: "whisper-large", label: "Whisper Large", costPerMin: 0.0048 },
  { id: "whisper-medium", label: "Whisper Medium", costPerMin: 0.0048 },
  { id: "whisper-small", label: "Whisper Small", costPerMin: 0.0048 },
  { id: "whisper-tiny", label: "Whisper Tiny", costPerMin: 0.0048 },
  { id: "whisper-base", label: "Whisper Base", costPerMin: 0.0048 },
];

// ── Deepgram presets (names and descriptions are in the catalog: deepgram.presets.<id>) ──

type DeepgramPresetId = "default" | "low_latency" | "high_accuracy" | "meeting_mode" | "economy";

interface DeepgramPreset {
  id: DeepgramPresetId;
  config: DeepgramConfig;
}

export const DEEPGRAM_PRESETS: DeepgramPreset[] = [
  {
    id: "default",
    config: {
      model: "nova-3", smart_format: false, interim_results: true,
      endpointing: 300, punctuate: true, diarize: true,
      profanity_filter: false, numerals: false, dictation: false,
      vad_events: true, keyterms: [],
    },
  },
  {
    id: "low_latency",
    config: {
      model: "nova-3", smart_format: false, interim_results: true,
      endpointing: 150, punctuate: false, diarize: false,
      profanity_filter: false, numerals: false, dictation: false,
      vad_events: true, keyterms: [],
    },
  },
  {
    id: "high_accuracy",
    config: {
      model: "nova-3", smart_format: true, interim_results: true,
      endpointing: 500, punctuate: true, diarize: true,
      profanity_filter: false, numerals: true, dictation: false,
      vad_events: true, keyterms: [],
    },
  },
  {
    id: "meeting_mode",
    config: {
      model: "nova-3", smart_format: true, interim_results: true,
      endpointing: 400, punctuate: true, diarize: true,
      profanity_filter: false, numerals: true, dictation: false,
      vad_events: true, keyterms: [],
    },
  },
  {
    id: "economy",
    config: {
      model: "nova-2", smart_format: false, interim_results: true,
      endpointing: 300, punctuate: true, diarize: false,
      profanity_filter: false, numerals: false, dictation: false,
      vad_events: false, keyterms: [],
    },
  },
];

export function configMatchesPreset(config: DeepgramConfig, preset: DeepgramConfig): boolean {
  return (
    config.model === preset.model &&
    config.smart_format === preset.smart_format &&
    config.interim_results === preset.interim_results &&
    config.endpointing === preset.endpointing &&
    config.punctuate === preset.punctuate &&
    // diarize follows the Speakers setting, not the preset
    config.profanity_filter === preset.profanity_filter &&
    config.numerals === preset.numerals &&
    config.dictation === preset.dictation &&
    config.vad_events === preset.vad_events
    // keyterms excluded from preset matching — user-specific
  );
}

export function DeepgramAdvancedSettings() {
  const t = useT("settings-stt");
  const deepgramConfig = useConfigStore((s) => s.deepgramConfig);
  const setDeepgramConfig = useConfigStore((s) => s.setDeepgramConfig);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const activePresetId = DEEPGRAM_PRESETS.find((p) => configMatchesPreset(deepgramConfig, p.config))?.id ?? "custom";

  const applyPreset = (preset: DeepgramPreset) => {
    setDeepgramConfig({ ...preset.config, keyterms: deepgramConfig.keyterms });
  };

  const updateField = <K extends keyof DeepgramConfig>(key: K, value: DeepgramConfig[K]) => {
    setDeepgramConfig({ ...deepgramConfig, [key]: value });
  };

  const price = (n: number) => t("deepgram.perMin", { price: formatNumber(n, { minimumFractionDigits: 4, maximumFractionDigits: 4 }) });
  const activeModel = DEEPGRAM_MODELS.find((m) => m.id === deepgramConfig.model);
  // Flux (/v2/listen) detects turns itself and has none of Nova's formatting,
  // endpointing, diarization or dictation options.
  const isFlux = deepgramConfig.model.startsWith("flux-");

  const presetChip =
    activePresetId === "custom" ? (
      <span className="rounded border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-meta font-semibold uppercase tracking-wide text-warning">
        {t("deepgram.custom")}
      </span>
    ) : (
      <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-meta font-semibold uppercase tracking-wide text-primary">
        {t(`deepgram.presets.${activePresetId}.label`)}
      </span>
    );

  return (
    <SettingsSection
      title={t("deepgram.title")}
      action={
        <span className="flex items-center gap-1.5">
          <Settings2 className="h-3.5 w-3.5 text-primary" aria-hidden />
          {presetChip}
        </span>
      }
    >
      <SettingRow
        layout="stacked"
        label={t("deepgram.preset.label")}
        description={activePresetId === "custom" ? t("deepgram.preset.custom") : t(`deepgram.presets.${activePresetId}.description`)}
        help={{ body: t("deepgram.preset.help"), defaultValue: t("deepgram.preset.default") }}
      >
        <Segmented
          label={t("deepgram.preset.label")}
          value={activePresetId === "custom" ? "" : activePresetId}
          onChange={(id) => {
            const preset = DEEPGRAM_PRESETS.find((p) => p.id === id);
            if (preset) applyPreset(preset);
          }}
          options={DEEPGRAM_PRESETS.map((p) => ({ value: p.id as string, label: t(`deepgram.presets.${p.id}.label`) }))}
          className="max-w-full flex-wrap"
        />
      </SettingRow>

      <SettingRow
        label={t("deepgram.model.label")}
        description={activeModel ? price(activeModel.costPerMin) : undefined}
        help={{ body: t("deepgram.model.help"), defaultValue: t("deepgram.model.default") }}
      >
        <Select
          label={t("deepgram.model.label")}
          value={deepgramConfig.model}
          onChange={(id) => updateField("model", id)}
          options={DEEPGRAM_MODELS.map((m) => ({
            value: m.id,
            label: m.label,
            description: t("deepgram.model.option", { description: t(`deepgram.model.desc.${m.id}`), price: price(m.costPerMin) }),
          }))}
        />
      </SettingRow>

      {isFlux && (
        <div className="bg-info/5 px-1">
          <p className="ui-body text-foreground/90">{t("deepgram.flux.main")}</p>
          <p className="ui-meta mt-1 text-muted-foreground/80">{t("deepgram.flux.caveat")}</p>
        </div>
      )}

      {/* Formatting and endpointing (Nova only) */}
      {!isFlux && (
        <>
          <ToggleRow
            label={t("deepgram.smartFormat.label")}
            description={t("deepgram.smartFormat.description")}
            help={{ body: t("deepgram.smartFormat.help"), defaultValue: t("deepgram.smartFormat.default") }}
            checked={deepgramConfig.smart_format}
            onChange={(v) => updateField("smart_format", v)}
          />
          <ToggleRow
            label={t("deepgram.interim.label")}
            description={t("deepgram.interim.description")}
            help={{ term: "partialFinal", body: t("deepgram.interim.help"), defaultValue: t("deepgram.interim.default") }}
            checked={deepgramConfig.interim_results}
            onChange={(v) => updateField("interim_results", v)}
          />
          <ToggleRow
            label={t("deepgram.punctuate.label")}
            description={t("deepgram.punctuate.description")}
            help={{ body: t("deepgram.punctuate.help"), defaultValue: t("deepgram.punctuate.default") }}
            checked={deepgramConfig.punctuate}
            onChange={(v) => updateField("punctuate", v)}
          />
          <ToggleRow
            label={t("deepgram.vad.label")}
            description={t("deepgram.vad.description")}
            help={{ term: "vad", body: t("deepgram.vad.help"), defaultValue: t("deepgram.vad.default") }}
            checked={deepgramConfig.vad_events}
            onChange={(v) => updateField("vad_events", v)}
          />

          <ToggleRow
            label={t("deepgram.endpointing.label")}
            description={deepgramConfig.endpointing === null ? t("deepgram.endpointing.off") : t("deepgram.endpointing.description")}
            help={{ body: t("deepgram.endpointing.help"), defaultValue: t("deepgram.endpointing.default") }}
            checked={deepgramConfig.endpointing !== null}
            onChange={(on) => updateField("endpointing", on ? 300 : null)}
          />
          {deepgramConfig.endpointing !== null && (
            <SliderRow
              label={t("deepgram.endpointing.threshold.label")}
              description={t("deepgram.endpointing.threshold.description")}
              help={{ term: "latency", body: t("deepgram.endpointing.threshold.help"), defaultValue: t("deepgram.endpointing.threshold.default") }}
              value={deepgramConfig.endpointing}
              display={t("deepgram.endpointing.threshold.ms", { value: deepgramConfig.endpointing })}
              min={10}
              max={2000}
              step={10}
              lowLabel={t("deepgram.endpointing.threshold.fast")}
              highLabel={t("deepgram.endpointing.threshold.slow")}
              onChange={(v) => updateField("endpointing", Math.round(v))}
            />
          )}
        </>
      )}

      {/* Keyterms come from the Vocabulary (one list for every engine); always visible */}
      <KeytermsFromVocabularyRow />

      <AdvancedToggle
        label={t("deepgram.advanced.show")}
        help={t("deepgram.advanced.help")}
        open={showAdvanced}
        onToggle={() => setShowAdvanced(!showAdvanced)}
      />

      {showAdvanced && (
        <>
          <SpeakersLinkRow />
          <ToggleRow
            label={t("deepgram.numerals.label")}
            description={t("deepgram.numerals.description")}
            help={{ body: t("deepgram.numerals.help"), defaultValue: t("deepgram.numerals.default") }}
            checked={deepgramConfig.numerals}
            onChange={(v) => updateField("numerals", v)}
          />
          <ToggleRow
            label={t("deepgram.profanity.label")}
            description={t("deepgram.profanity.description")}
            help={{ body: t("deepgram.profanity.help"), defaultValue: t("deepgram.profanity.default") }}
            checked={deepgramConfig.profanity_filter}
            onChange={(v) => updateField("profanity_filter", v)}
          />
          {!isFlux && (
            <ToggleRow
              label={t("deepgram.dictation.label")}
              description={t("deepgram.dictation.description")}
              help={{ body: t("deepgram.dictation.help"), defaultValue: t("deepgram.dictation.default") }}
              checked={deepgramConfig.dictation}
              onChange={(v) => updateField("dictation", v)}
            />
          )}
        </>
      )}
    </SettingsSection>
  );
}
