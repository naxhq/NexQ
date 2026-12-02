import { useEffect, useId, useMemo, useState } from "react";
import { Cloud, Lock } from "lucide-react";
import { Button, Dialog, Select, Switch } from "../../ui";
import { cn } from "../../lib/utils";
import { STT_LANGUAGES } from "../../lib/sttLanguages";
import { listImportProviders, startRetranscribe } from "../../lib/ipc";
import type { ImportProviderOption, RetranscribeInfo } from "../../lib/types";
import { useConfigStore } from "../../stores/configStore";
import { showToast } from "../../stores/toastStore";
import { chooseProvider, optionKey } from "../import/importForm";

const hintClass = "ui-meta text-muted-foreground";

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : typeof e === "string" ? e : "Something went wrong.";
}

/** The providers that can take a recording, one to pick. */
function ProviderChoices({ name, options, value, onChange }: { name: string; options: ImportProviderOption[]; value: string | null; onChange: (key: string) => void }) {
  return (
    <div role="radiogroup" aria-label={name} className="space-y-1.5">
      {options.map((o) => {
        const key = optionKey(o);
        const selected = key === value;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={!o.available}
            onClick={() => onChange(key)}
            className={cn(
              "ui-focus ui-r-lg flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-55",
              selected ? "border-primary/60 bg-primary/5" : "border-border hover:bg-accent/50",
            )}
          >
            {o.uploads ? <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
            <span className="min-w-0 flex-1">
              <span className="ui-section block text-foreground">{o.label}</span>
              <span className={cn(hintClass, "block")}>{o.available ? o.detail : o.unavailable_reason}</span>
            </span>
          </button>
        );
      })}
      {options.length === 0 && <p className={hintClass}>Looking for what can transcribe a recording</p>}
    </div>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
  meetingId: string;
  info: RetranscribeInfo | null;
  /** The job was queued (the versions list shows it while it works). */
  onStarted: () => void;
}

/**
 * "Transcribe again": the saved recording goes through speech-to-text once more, with a provider the user
 * picks (one for each side of a recording that kept them apart). The result is a new transcript beside the
 * old one; nothing changes until the user switches to it.
 */
export function RetranscribeDialog({ open, onClose, meetingId, info, onStarted }: Props) {
  const sharedLanguage = useConfigStore((s) => s.sttLanguage);
  const saved = useConfigStore((s) => s.importProvider);
  const them = useConfigStore((s) => s.meetingAudioConfig?.them ?? null);
  const [language, setLanguage] = useState("auto");
  const [options, setOptions] = useState<ImportProviderOption[]>([]);
  const [themKey, setThemKey] = useState<string | null>(null);
  const [youKey, setYouKey] = useState<string | null>(null);
  const [separate, setSeparate] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uid = useId();

  const split = info?.layout === "split";

  useEffect(() => {
    if (!open) return;
    setLanguage(sharedLanguage || "auto");
    setSeparate(false);
    setStarting(false);
    setError(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // What can transcribe a file, again when the language changes (a model may not cover it).
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    listImportProviders(language, them?.stt_provider ?? null, them?.local_model_id ?? null)
      .then((list) => {
        if (cancelled) return;
        setOptions(list);
        const keep = (current: string | null) => {
          const stay = current ? list.find((o) => optionKey(o) === current && o.available) : undefined;
          const pick = stay ?? chooseProvider(list, saved);
          return pick ? optionKey(pick) : null;
        };
        setThemKey(keep);
        setYouKey(keep);
      })
      .catch(() => {
        if (!cancelled) setOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, language]); // eslint-disable-line react-hooks/exhaustive-deps

  const languages = useMemo(() => STT_LANGUAGES.map((l) => ({ value: l.value, label: l.label })), []);
  const them_ = options.find((o) => optionKey(o) === themKey) ?? null;
  const you_ = separate ? options.find((o) => optionKey(o) === youKey) ?? null : them_;
  const nothingUsable = options.length > 0 && options.every((o) => !o.available);
  const unavailable = info && !info.available ? info.reason : null;
  const uploads = !!(them_?.uploads || (split && you_?.uploads));
  const canStart = !!them_ && !!you_ && !unavailable && !starting;

  const submit = async () => {
    if (!them_ || !you_) return;
    setStarting(true);
    setError(null);
    try {
      await startRetranscribe({
        meeting_id: meetingId,
        language,
        you_provider: you_.id,
        you_model: you_.model,
        them_provider: them_.id,
        them_model: them_.model,
      });
      showToast("Transcribing again. The new transcript appears under Versions when it is ready.", "info");
      onStarted();
      onClose();
    } catch (e) {
      setError(messageOf(e));
      setStarting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissible={!starting}
      size="lg"
      title="Transcribe again"
      description="The recording is transcribed once more and the result is kept as a new transcript. Your current one stays as it is until you switch."
      footer={
        <>
          <Button onClick={onClose} disabled={starting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={!canStart}>
            Transcribe again
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {unavailable && (
          <p role="alert" className="ui-body text-foreground">
            {unavailable}
          </p>
        )}
        <div>
          <span className="ui-meta mb-1 block font-medium text-muted-foreground">Language</span>
          <Select label="Language of the meeting" value={language} onChange={setLanguage} options={languages} filterable disabled={!!unavailable} />
        </div>

        <fieldset className="min-w-0" disabled={!!unavailable}>
          <legend className="ui-meta mb-1 font-medium text-muted-foreground">{split ? (separate ? "Transcribe the other people with" : "Transcribe with") : "Transcribe with"}</legend>
          <ProviderChoices name={split && separate ? "Transcribe the other people with" : "Transcribe with"} options={options} value={themKey} onChange={setThemKey} />
        </fieldset>

        {split && (
          <div>
            <Switch checked={separate} onChange={setSeparate} label="Use another provider for my microphone" description="Your voice and the other people were recorded apart, so each can have its own." disabled={!!unavailable} />
            {separate && (
              <fieldset className="mt-3 min-w-0">
                <legend className="ui-meta mb-1 font-medium text-muted-foreground">Transcribe my microphone with</legend>
                <ProviderChoices name="Transcribe my microphone with" options={options} value={youKey} onChange={setYouKey} />
              </fieldset>
            )}
          </div>
        )}
        {info && !split && !unavailable && (
          <p id={`${uid}-mixed`} role="note" className="ui-meta rounded-lg bg-accent/60 px-3 py-2 text-foreground">
            This recording has everyone on one track. The new transcript is made as one stream, and each line takes the speaker of the line it overlaps most in time (else Unknown).
          </p>
        )}

        {nothingUsable && <p className={hintClass}>Nothing is set up to transcribe a file yet. Add a key for a cloud service, or download a model, in Settings.</p>}
        {uploads && (
          <p role="note" className="ui-meta rounded-lg bg-accent/60 px-3 py-2 text-foreground">
            The audio will be sent to {them_?.uploads ? them_.label.split(" (")[0] : you_?.label.split(" (")[0]} to be transcribed. Pick a model on this PC to keep it here.
          </p>
        )}
        {!uploads && them_ && (
          <p role="note" className={hintClass}>
            The audio stays on this PC. A long recording can take a while, and it waits while a meeting is running.
          </p>
        )}
        {error && (
          <p role="alert" className="ui-body text-destructive">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
