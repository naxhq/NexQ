// The Deepgram settings card of the STT tab: presets, model, formatting switches, endpointing and
// the less common options. Speakers and keyterms are not set here (one setting for every engine).

import { Settings2 } from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import { formatNumber, useT } from "../i18n";
import { Segmented, SettingRow } from "../ui";
import { cn } from "../lib/utils";
import type { DeepgramConfig } from "../lib/types";
import { TruncatedText } from "../ui/TruncatedText";
import { SettingsSection } from "./SettingsSection";
import { KeytermsFromVocabularyRow } from "./KeytermsFromVocabularyRow";
import { SpeakersLinkRow } from "./SpeakersLinkRow";
import { SliderRow, ToggleRow } from "./SttWhisperTuning";

// ── Deepgram models (names are product names; the descriptions are in the catalog) ──

type DeepgramTier = "latest" | "flux" | "standard" | "economy" | "whisper";

interface DeepgramModelInfo {
  id: string;
  label: string;
  tier: DeepgramTier;
  costPerMin: number;
}

/** The colour of a tier's price. Only the latest model gets a badge, as before. */
const TIER_TEXT: Record<DeepgramTier, string> = {
  latest: "text-success",
  flux: "text-info",
  standard: "text-info",
  economy: "text-warning",
  whisper: "text-purple-400",
};

export const DEEPGRAM_MODELS: DeepgramModelInfo[] = [
  { id: "nova-3", label: "Nova 3", tier: "latest", costPerMin: 0.0059 },
  { id: "flux-general-en", label: "Flux", tier: "flux", costPerMin: 0.0077 },
  { id: "flux-general-multi", label: "Flux Multilingual", tier: "flux", costPerMin: 0.0078 },
  { id: "nova-2", label: "Nova 2", tier: "standard", costPerMin: 0.0043 },
  { id: "nova", label: "Nova", tier: "standard", costPerMin: 0.0043 },
  { id: "enhanced", label: "Enhanced", tier: "standard", costPerMin: 0.0043 },
  { id: "base", label: "Base", tier: "economy", costPerMin: 0.0043 },
  { id: "whisper-large", label: "Whisper Large", tier: "whisper", costPerMin: 0.0048 },
  { id: "whisper-medium", label: "Whisper Medium", tier: "whisper", costPerMin: 0.0048 },
  { id: "whisper-small", label: "Whisper Small", tier: "whisper", costPerMin: 0.0048 },
  { id: "whisper-tiny", label: "Whisper Tiny", tier: "whisper", costPerMin: 0.0048 },
  { id: "whisper-base", label: "Whisper Base", tier: "whisper", costPerMin: 0.0048 },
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

  const activePresetId = DEEPGRAM_PRESETS.find((p) => configMatchesPreset(deepgramConfig, p.config))?.id ?? "custom";

  const applyPreset = (preset: DeepgramPreset) => {
    setDeepgramConfig({ ...preset.config, keyterms: deepgramConfig.keyterms });
  };

  const updateField = <K extends keyof DeepgramConfig>(key: K, value: DeepgramConfig[K]) => {
    setDeepgramConfig({ ...deepgramConfig, [key]: value });
  };

  const price = (n: number) => t("deepgram.perMin", { price: formatNumber(n, { minimumFractionDigits: 4, maximumFractionDigits: 4 }) });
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
        layout="stacked"
        label={t("deepgram.model.label")}
        help={{ body: t("deepgram.model.help"), defaultValue: t("deepgram.model.default") }}
      >
        <div role="radiogroup" aria-label={t("deepgram.model.label")} className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {DEEPGRAM_MODELS.map((m) => {
            const selected = deepgramConfig.model === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-model={m.id}
                onClick={() => updateField("model", m.id)}
                className={cn(
                  "ui-focus flex min-w-0 flex-col items-start rounded-lg border px-3 py-2 text-left transition-all",
                  selected
                    ? "border-primary bg-primary/10 ring-1 ring-primary/20"
                    : "border-border/30 hover:border-border/60 hover:bg-accent/40",
                )}
              >
                <span className="flex max-w-full items-center gap-1.5">
                  <TruncatedText text={m.label} className={cn("min-w-0 text-xs font-semibold", selected ? "text-primary" : "text-foreground")} />
                  {m.tier === "latest" && (
                    // The same small pill as the provider cards' Ready / No Key badges.
                    <span className="inline-flex shrink-0 items-center rounded-full border border-success/20 bg-success/20 px-1.5 py-0.5 text-[8px] font-semibold tracking-wide text-success">
                      {t("deepgram.model.tier.latest")}
                    </span>
                  )}
                </span>
                <span className="ui-meta mt-0.5 text-muted-foreground/80">{t(`deepgram.model.desc.${m.id}`)}</span>
                <span className={cn("ui-meta mt-0.5 font-mono", TIER_TEXT[m.tier])}>{price(m.costPerMin)}</span>
              </button>
            );
          })}
        </div>
      </SettingRow>

      {isFlux && (
        <div className="rounded-lg border border-info/20 bg-info/5 px-3 py-2">
          <p className="text-xs text-foreground/90">{t("deepgram.flux.main")}</p>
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
    </SettingsSection>
  );
}
