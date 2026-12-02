import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Cloud, FileAudio, Loader2, Lock } from "lucide-react";
import { Button, Dialog, Select } from "../../ui";
import { STT_LANGUAGES } from "../../lib/sttLanguages";
import { listImportProviders, pickMediaFile, probeMediaFile, startImport } from "../../lib/ipc";
import { messageOf } from "../../lib/plainError";
import { useConfigStore } from "../../stores/configStore";
import { showToast } from "../../stores/toastStore";
import { defaultWorkspaceOf, useWorkspaceStore, workspaceById } from "../../stores/workspaceStore";
import { cn } from "../../lib/utils";
import { fieldClass, hintClass, labelClass } from "../../workspace/styles";
import type { ImportProviderOption, MediaInfo } from "../../lib/types";
import { useImportDialog } from "./importDialogStore";
import { chooseProvider, formatDuration, formatSize, fromLocalInput, hasErrors, MAX_TITLE, optionKey, toLocalInput, validateImport } from "./importForm";

/**
 * "Add a meeting from a recording": the file, when it was recorded, a title, the workspace,
 * the language and who transcribes it. Starting it queues a background job (a row in the
 * meetings list shows it); the meeting appears when the job is done.
 */
export function ImportRecordingDialog() {
  const { open, path: openedWith, hide } = useImportDialog();
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const sharedLanguage = useConfigStore((s) => s.sttLanguage);
  const saved = useConfigStore((s) => s.importProvider);
  const setImportProvider = useConfigStore((s) => s.setImportProvider);
  const them = useConfigStore((s) => s.meetingAudioConfig?.them ?? null);

  const choosable = useMemo(() => workspaces.filter((w) => !w.archived), [workspaces]);
  const [info, setInfo] = useState<MediaInfo | null>(null);
  const [probing, setProbing] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [when, setWhen] = useState("");
  const [title, setTitle] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [language, setLanguage] = useState("auto");
  const [options, setOptions] = useState<ImportProviderOption[]>([]);
  const [providerKey, setProviderKey] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [triedStart, setTriedStart] = useState(false);
  const chooseRef = useRef<HTMLButtonElement | null>(null);
  const radioRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const load = useCallback(async (path: string) => {
    setProbing(true);
    setFileError(null);
    setStartError(null);
    try {
      const probed = await probeMediaFile(path);
      setInfo(probed);
      setWhen(toLocalInput(probed.recorded_at));
    } catch (e) {
      setInfo(null);
      setFileError(messageOf(e));
    } finally {
      setProbing(false);
    }
  }, []);

  // Each time the dialog opens: a clean form, on the file a drop brought.
  useEffect(() => {
    if (!open) return;
    setInfo(null);
    setFileError(null);
    setStartError(null);
    setTriedStart(false);
    setStarting(false);
    setTitle("");
    setWhen("");
    const all = useWorkspaceStore.getState().workspaces;
    const asked = workspaceById(all, useWorkspaceStore.getState().openId);
    setWorkspaceId(asked && !asked.archived ? asked.id : defaultWorkspaceOf(all).id);
    setLanguage(sharedLanguage || "auto");
    if (openedWith) void load(openedWith);
  }, [open, openedWith]); // eslint-disable-line react-hooks/exhaustive-deps

  // What can transcribe a file, again when the language changes (a model may not cover it).
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    listImportProviders(language, them?.stt_provider ?? null, them?.local_model_id ?? null)
      .then((list) => {
        if (cancelled) return;
        setOptions(list);
        setProviderKey((current) => {
          const keep = current ? list.find((o) => optionKey(o) === current && o.available) : undefined;
          const pick = keep ?? chooseProvider(list, saved);
          return pick ? optionKey(pick) : null;
        });
      })
      .catch(() => {
        if (!cancelled) setOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, language]); // eslint-disable-line react-hooks/exhaustive-deps

  const provider = options.find((o) => optionKey(o) === providerKey) ?? null;

  // The WAI-ARIA radio pattern: one tab stop (the chosen one, else the first usable one), the arrow
  // keys move the choice and the focus together, skipping what is not available.
  const usableKeys = options.filter((o) => o.available).map(optionKey);
  const tabStop = providerKey && usableKeys.includes(providerKey) ? providerKey : (usableKeys[0] ?? null);
  const moveChoice = (from: string, key: string) => {
    if (usableKeys.length === 0) return;
    const at = usableKeys.indexOf(from);
    let next: string | undefined;
    if (key === "ArrowDown" || key === "ArrowRight") next = usableKeys[(at + 1) % usableKeys.length];
    else if (key === "ArrowUp" || key === "ArrowLeft") next = usableKeys[(at - 1 + usableKeys.length) % usableKeys.length];
    else if (key === "Home") next = usableKeys[0];
    else if (key === "End") next = usableKeys[usableKeys.length - 1];
    if (next === undefined) return;
    setProviderKey(next);
    radioRefs.current[next]?.focus();
  };
  const errors = validateImport({ info, when, title, workspaceId, language, provider });
  const shown = triedStart ? errors : {};

  const choose = async () => {
    try {
      const picked = await pickMediaFile();
      if (picked) await load(picked);
    } catch (e) {
      setFileError(messageOf(e));
    }
  };

  const submit = async () => {
    setTriedStart(true);
    if (hasErrors(errors) || !info || !provider) return;
    const iso = fromLocalInput(when);
    if (!iso) return;
    setStarting(true);
    setStartError(null);
    try {
      await startImport({
        path: info.path,
        title: title.trim() || null,
        start_time: iso,
        workspace_id: workspaceId,
        language,
        provider: provider.id,
        model: provider.model,
      });
      setImportProvider({ id: provider.id, model: provider.model });
      showToast("Adding the recording. You can follow it in the meetings list.", "info");
      hide();
    } catch (e) {
      setStartError(messageOf(e));
      setStarting(false);
    }
  };

  const languages = useMemo(() => STT_LANGUAGES.map((l) => ({ value: l.value, label: l.label })), []);
  const workspaceOptions = useMemo(() => choosable.map((w) => ({ value: w.id, label: w.name })), [choosable]);
  const nothingUsable = options.length > 0 && options.every((o) => !o.available);

  return (
    <Dialog
      open={open}
      onClose={() => !starting && hide()}
      dismissible={!starting}
      title="Add a meeting from a recording"
      description="A recording from your phone or another app becomes a past meeting, with a transcript, a summary and the audio."
      size="lg"
      initialFocusRef={chooseRef}
      footer={
        <>
          <Button onClick={hide} disabled={starting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={starting || probing || !info} aria-busy={starting}>
            {starting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Add meeting
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <section aria-label="Recording">
          {info ? (
            <div className="flex items-start gap-3 rounded-xl border border-border bg-card/50 px-3 py-2.5">
              <FileAudio className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="ui-section truncate text-foreground">{info.file_name}</p>
                <p className={hintClass}>
                  {formatDuration(info.duration_ms)} · {info.format} · {info.codec}
                  {info.has_video ? " · audio of a video" : ""} · {formatSize(info.size_bytes)}
                </p>
              </div>
              <Button size="sm" onClick={choose} ref={chooseRef}>
                Change
              </Button>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border px-3 py-4 text-center">
              <Button onClick={choose} ref={chooseRef} disabled={probing} aria-busy={probing}>
                {probing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <FileAudio className="h-3.5 w-3.5" aria-hidden="true" />}
                {probing ? "Reading the file" : "Choose a recording"}
              </Button>
              <p className={cn(hintClass, "mt-2")}>Audio or video: MP3, M4A, WAV, FLAC, Ogg, Opus, MP4, MKV, WebM. You can also drop a file on the window.</p>
            </div>
          )}
          {(fileError || shown.file) && (
            <p role="alert" className="ui-meta mt-1.5 text-destructive">
              {fileError ?? shown.file}
            </p>
          )}
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="import-title" className={labelClass}>
              Title <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <input
              id="import-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={info ? info.file_name.replace(/\.[^.]+$/, "") : "The name of the file"}
              className={fieldClass}
              aria-invalid={!!shown.title}
              aria-describedby={shown.title ? "import-title-error" : undefined}
            />
            {shown.title && (
              <p id="import-title-error" role="alert" className="ui-meta mt-1 text-destructive">
                {shown.title} (up to {MAX_TITLE})
              </p>
            )}
          </div>
          <div>
            <label htmlFor="import-when" className={labelClass}>
              Recorded on
            </label>
            <input id="import-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={fieldClass} aria-invalid={!!shown.when} aria-describedby="import-when-hint" />
            <p id="import-when-hint" className={cn(hintClass, "mt-1")}>
              {info ? (info.recorded_at_source === "metadata" ? "From the date in the file." : "From when the file was last saved. Change it if you know better.") : "Filled in from the file."}
            </p>
            {shown.when && (
              <p role="alert" className="ui-meta mt-1 text-destructive">
                {shown.when}
              </p>
            )}
          </div>
          <div>
            <span className={labelClass}>Workspace</span>
            <Select label="Workspace" value={workspaceId || null} onChange={setWorkspaceId} options={workspaceOptions} filterable={workspaceOptions.length > 6} />
            {shown.workspace && (
              <p role="alert" className="ui-meta mt-1 text-destructive">
                {shown.workspace}
              </p>
            )}
          </div>
          <div>
            <span className={labelClass}>Language</span>
            <Select label="Language of the recording" value={language} onChange={setLanguage} options={languages} filterable />
            {shown.language && (
              <p role="alert" className="ui-meta mt-1 text-destructive">
                {shown.language}
              </p>
            )}
          </div>
        </div>

        <fieldset className="min-w-0">
          <legend className={labelClass}>Transcribe with</legend>
          <div role="radiogroup" aria-label="Transcribe with" className="space-y-1.5">
            {options.map((o) => {
              const key = optionKey(o);
              const selected = key === providerKey;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={key === tabStop ? 0 : -1}
                  ref={(el) => {
                    radioRefs.current[key] = el;
                  }}
                  disabled={!o.available}
                  onClick={() => setProviderKey(key)}
                  onKeyDown={(e) => {
                    if (!["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"].includes(e.key)) return;
                    e.preventDefault();
                    moveChoice(key, e.key);
                  }}
                  className={cn(
                    "flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left outline-none transition-colors ui-focus ui-r-lg disabled:cursor-not-allowed disabled:opacity-55",
                    selected ? "border-primary/60 bg-primary/5" : "border-border hover:bg-accent/50",
                  )}
                >
                  {o.uploads ? <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">
                    <span className="ui-section block text-foreground">
                      {o.label}
                      {o.is_default && <span className="ui-meta ml-2 font-normal text-muted-foreground">Suggested</span>}
                    </span>
                    <span className={cn(hintClass, "block")}>{o.available ? o.detail : o.unavailable_reason}</span>
                  </span>
                </button>
              );
            })}
            {options.length === 0 && <p className={hintClass}>Looking for what can transcribe a recording</p>}
          </div>
          {nothingUsable && <p className={cn(hintClass, "mt-1.5")}>Nothing is set up to transcribe a file yet. Add a key for a cloud service, or download a model, in Settings.</p>}
          {provider?.uploads && (
            <p role="note" className="ui-meta mt-2 rounded-lg bg-accent/60 px-3 py-2 text-foreground">
              Your audio will be sent to {provider.label.split(" (")[0]} to be transcribed. Pick a model on this PC to keep it here.
            </p>
          )}
          {provider && !provider.uploads && (
            <p role="note" className={cn(hintClass, "mt-2")}>
              The audio stays on this PC. A long recording can take a while, and it waits while a meeting is running.
            </p>
          )}
          {shown.provider && (
            <p role="alert" className="ui-meta mt-1 text-destructive">
              {shown.provider}
            </p>
          )}
        </fieldset>

        {startError && (
          <p role="alert" className="ui-body text-destructive">
            {startError}
          </p>
        )}
      </div>
    </Dialog>
  );
}
