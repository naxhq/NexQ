// Wizard Step 3: speech to text. Leads with "On this PC (recommended)": the Parakeet download, right here.
// Online engines come below, each saying where the audio goes. Nothing is downloaded or sent anywhere
// until the person clicks; skipping this step keeps "needs setup" and the Start button says why.

import { useState, useEffect } from "react";
import { useConfigStore } from "../../stores/configStore";
import { hasApiKey } from "../../lib/ipc";
import { hasSttCredential } from "../../lib/whisperApi";
import type { STTProviderType, MeetingAudioConfig } from "../../lib/types";
import { useT } from "../../i18n";
import { HelpTip } from "../../ui";
import { cn } from "../../lib/utils";
import { Globe, Cloud, Zap, CheckCircle, AlertCircle } from "lucide-react";
import { LocalSpeechCard } from "./LocalSpeechCard";
import { radioArrowKeys } from "./radioKeys";
import { sttEngineOffered } from "../../lib/sttGroups";

export interface ProviderChoice {
  value: STTProviderType;
  label: string;
  icon: React.ReactNode;
  requiresKey: boolean;
  free: boolean;
  preview?: boolean;
}

// The online engines the first-run step offers (the local ones are chosen in the card above; the other
// local engines, such as Whisper.cpp, are chosen in Settings). Each one's "where audio goes" line and
// its help are in the wizard catalog under stt.online.provider.<value>.
export const WIZARD_STT_PROVIDERS: ProviderChoice[] = [
  { value: "web_speech", label: "Web Speech API", icon: <Globe className="h-4 w-4" />, requiresKey: false, free: true },
  { value: "deepgram", label: "Deepgram", icon: <Cloud className="h-4 w-4" />, requiresKey: true, free: false },
  { value: "whisper_api", label: "Whisper API", icon: <Cloud className="h-4 w-4" />, requiresKey: true, free: false },
  { value: "azure_mai_streaming", label: "Azure MAI Streaming", icon: <Cloud className="h-4 w-4" />, requiresKey: true, free: false, preview: true },
  { value: "groq_whisper", label: "Groq Whisper", icon: <Zap className="h-4 w-4" />, requiresKey: true, free: false },
  { value: "google_live", label: "Google transcription", icon: <Cloud className="h-4 w-4" />, requiresKey: true, free: false },
  { value: "cartesia", label: "Cartesia", icon: <Cloud className="h-4 w-4" />, requiresKey: true, free: false },
];

// The engines this platform can run (no Web Speech on Linux: WebKitGTK has no SpeechRecognition).
const youProviders = WIZARD_STT_PROVIDERS.filter((p) => sttEngineOffered(p.value));
const themProviders = youProviders.filter((p) => p.value !== "web_speech");

export function STTSetupStep() {
  const t = useT("wizard");
  const meetingAudioConfig = useConfigStore((s) => s.meetingAudioConfig);
  const setMeetingAudioConfig = useConfigStore((s) => s.setMeetingAudioConfig);

  const [keyStatus, setKeyStatus] = useState<Record<string, boolean>>({});
  const [keysChecked, setKeysChecked] = useState(false);

  // Which API keys are saved (read from the system credential store; nothing is sent anywhere)
  useEffect(() => {
    let gone = false;
    async function check() {
      const providers = ["deepgram", "whisper_api", "azure_speech", "azure_mai_streaming", "groq_whisper", "google_live", "cartesia"];
      const status: Record<string, boolean> = {};
      for (const p of providers) {
        try {
          status[p] = await hasSttCredential(p);
          if (p === "azure_mai_streaming" && status[p]) {
            status[p] = await hasApiKey("azure_mai_streaming_region");
          }
        } catch {
          status[p] = false;
        }
      }
      if (gone) return;
      setKeyStatus(status);
      setKeysChecked(true);
    }
    void check();
    return () => {
      gone = true;
    };
  }, []);

  // A choice is saved when it is made, not when the step opens: opening the step changes nothing.
  const choose = (side: "you" | "them", provider: STTProviderType) => {
    const current = useConfigStore.getState().meetingAudioConfig;
    if (!current) return;
    const party = current[side];
    const updated: MeetingAudioConfig = {
      ...current,
      [side]: { ...party, stt_provider: provider, local_model_id: undefined },
      preset_name: null,
    };
    setMeetingAudioConfig(updated);
  };

  const youSTT = meetingAudioConfig?.you.stt_provider;
  const themSTT = meetingAudioConfig?.them.stt_provider;

  return (
    <div className="flex flex-col items-center">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 shadow-md shadow-primary/10">
          <Globe className="h-7 w-7 text-primary" aria-hidden="true" />
        </div>
        <h2 className="text-2xl font-bold text-foreground">{t("stt.title")}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("stt.intro")}</p>
      </div>

      <div className="w-full max-w-lg space-y-6">
        <LocalSpeechCard />

        <div>
          <div className="mb-1 flex items-center">
            <h3 className="text-sm font-semibold text-foreground">{t("stt.online.heading")}</h3>
            <HelpTip label={t("stt.online.heading")} body={t("stt.online.headingHelp")} className="ml-0.5" />
          </div>
          <p className="mb-4 text-xs leading-relaxed text-muted-foreground">{t("stt.online.blurb")}</p>

          <ProviderGroup
            id="stt-you"
            side="you"
            sideLabel={t("stt.online.you")}
            badgeClass="bg-primary/10 text-primary"
            providers={youProviders}
            selected={youSTT}
            keyStatus={keyStatus}
            checked={keysChecked}
            onSelect={(p) => choose("you", p)}
          />
          <div className="mt-6" />
          <ProviderGroup
            id="stt-them"
            side="them"
            sideLabel={t("stt.online.them")}
            badgeClass="bg-muted text-muted-foreground"
            providers={themProviders}
            selected={themSTT}
            keyStatus={keyStatus}
            checked={keysChecked}
            onSelect={(p) => choose("them", p)}
            note={t("stt.online.themNoWebSpeech")}
          />
        </div>
      </div>
    </div>
  );
}

function ProviderGroup({
  id,
  side,
  sideLabel,
  badgeClass,
  providers,
  selected,
  keyStatus,
  checked,
  onSelect,
  note,
}: {
  id: string;
  side: "you" | "them";
  sideLabel: string;
  badgeClass: string;
  providers: ProviderChoice[];
  selected: STTProviderType | undefined;
  keyStatus: Record<string, boolean>;
  checked: boolean;
  onSelect: (p: STTProviderType) => void;
  note?: string;
}) {
  const t = useT("wizard");
  const labelId = `${id}-label`;
  const hasSelection = providers.some((p) => p.value === selected);
  return (
    <div>
      <p id={labelId} className="mb-3 flex items-center gap-2.5 text-sm font-medium text-foreground">
        <span className={cn("rounded-lg px-2 py-1 text-meta font-semibold uppercase tracking-wide", badgeClass)}>{side === "you" ? t("stt.online.youBadge") : t("stt.online.themBadge")}</span>
        {sideLabel}
      </p>
      <div role="radiogroup" aria-labelledby={labelId} onKeyDown={radioArrowKeys} className="grid grid-cols-1 gap-2">
        {providers.map((p, i) => (
          <ProviderRow
            key={p.value}
            provider={p}
            selected={selected === p.value}
            tabStop={selected === p.value || (i === 0 && !hasSelection)}
            hasKey={p.requiresKey ? keyStatus[p.value] ?? false : true}
            onSelect={() => onSelect(p.value)}
          />
        ))}
      </div>
      <MissingKeyNote provider={selected} keyStatus={keyStatus} checked={checked} />
      {note && <p className="mt-1 text-meta text-muted-foreground">{note}</p>}
    </div>
  );
}

/** One plain line when the chosen online engine needs an API key that is not saved yet. */
function MissingKeyNote({ provider, keyStatus, checked }: { provider: STTProviderType | undefined; keyStatus: Record<string, boolean>; checked: boolean }) {
  const t = useT("wizard");
  const choice = WIZARD_STT_PROVIDERS.find((p) => p.value === provider);
  if (!checked || !choice?.requiresKey || keyStatus[choice.value]) return null;
  return (
    <p role="status" className="mt-2 text-xs leading-relaxed text-amber-700 dark:text-warning">
      {choice.value === "azure_mai_streaming" ? t("stt.online.needsKeyMai", { name: choice.label }) : t("stt.online.needsKey", { name: choice.label })}
    </p>
  );
}

function ProviderRow({
  provider,
  selected,
  tabStop,
  hasKey,
  onSelect,
}: {
  provider: ProviderChoice;
  selected: boolean;
  tabStop: boolean;
  hasKey: boolean;
  onSelect: () => void;
}) {
  const t = useT("wizard");
  return (
    <div
      data-help-row=""
      className={cn(
        "flex items-start gap-1 rounded-xl border pr-1 transition-all duration-150",
        selected ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/20" : "border-border/40 hover:border-border/60 hover:bg-accent/20",
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        tabIndex={tabStop ? 0 : -1}
        onClick={onSelect}
        className="ui-focus flex min-w-0 flex-1 items-center gap-3.5 rounded-xl px-4 py-3.5 text-left outline-none"
      >
        <span className={selected ? "text-primary" : "text-muted-foreground"}>{provider.icon}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-foreground">{provider.label}</span>
            {provider.free && <span className="rounded-md bg-success/10 px-1.5 py-0.5 text-meta font-semibold text-success">{t("stt.online.free")}</span>}
            {provider.preview && (
              <span className="rounded-md border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-meta font-semibold text-warning">{t("stt.online.preview")}</span>
            )}
            {provider.requiresKey && hasKey && <CheckCircle role="img" aria-label={t("stt.online.keyOk")} className="h-3 w-3 text-success" />}
            {provider.requiresKey && !hasKey && <AlertCircle role="img" aria-label={t("stt.online.keyMissing")} className="h-3 w-3 text-amber-700 dark:text-warning" />}
          </span>
          <span className="block text-xs text-muted-foreground">{t(`stt.online.provider.${provider.value}.audio`)}</span>
        </span>
      </button>
      <HelpTip label={provider.label} body={t(`stt.online.provider.${provider.value}.help`)} className="mt-3" />
    </div>
  );
}
