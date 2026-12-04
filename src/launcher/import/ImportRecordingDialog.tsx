import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileAudio, Loader2 } from "lucide-react";
import { Button, Dialog, Select, Tooltip } from "../../ui";
import { intlLocale, useLanguage, useT } from "../../i18n";
import { KeyActionTip } from "../KeyActionTip";
import { sttLanguageOptions } from "../../lib/sttLanguages";
import { listImportProviders, pickMediaFile, probeMediaFile, startImport } from "../../lib/ipc";
import { messageOf } from "../../lib/plainError";
import { useConfigStore } from "../../stores/configStore";
import { showToast } from "../../stores/toastStore";
import { defaultWorkspaceOf, useWorkspaceStore, workspaceById } from "../../stores/workspaceStore";
import { workspaceDisplayName } from "../../lib/displayNames";
import { cn } from "../../lib/utils";
import { fieldClass, hintClass, labelClass } from "../../workspace/styles";
import type { ImportProviderOption, MediaInfo } from "../../lib/types";
import { useImportDialog } from "./importDialogStore";
import { ProviderRadioGroup } from "./ProviderRadioGroup";
import { chooseProvider, formatDuration, formatSize, fromLocalInput, hasErrors, MAX_TITLE, optionKey, toLocalInput, uploadTargets, validateImport } from "./importForm";
import { TruncatedText } from "../../ui/TruncatedText";

/**
 * "Add a meeting from a recording": the file, when it was recorded, a title, the workspace,
 * the language and who transcribes it. Starting it queues a background job (a row in the
 * meetings list shows it); the meeting appears when the job is done.
 */
export function ImportRecordingDialog() {
  const t = useT("launcher");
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
      showToast(t("import.dialog.added"), "info");
      hide();
    } catch (e) {
      setStartError(messageOf(e));
      setStarting(false);
    }
  };

  const uiLanguage = useLanguage();
  const languages = useMemo(() => sttLanguageOptions(intlLocale(uiLanguage)), [uiLanguage]);
  const workspaceOptions = useMemo(() => choosable.map((w) => ({ value: w.id, label: workspaceDisplayName(w, t) })), [choosable, t]);
  const nothingUsable = options.length > 0 && options.every((o) => !o.available);

  return (
    <Dialog
      open={open}
      onClose={() => !starting && hide()}
      dismissible={!starting}
      title={t("import.dialog.title")}
      description={t("import.dialog.description")}
      size="lg"
      initialFocusRef={chooseRef}
      footer={
        <>
          <Button onClick={hide} disabled={starting}>
            {t("import.dialog.cancel")}
          </Button>
          <Tooltip content={<KeyActionTip name={t("import.dialog.add")} effect={t("help.import")} />}>
            <Button variant="primary" onClick={submit} disabled={starting || probing || !info} aria-busy={starting}>
              {starting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              {t("import.dialog.add")}
            </Button>
          </Tooltip>
        </>
      }
    >
      <div className="space-y-4">
        <section aria-label={t("import.dialog.recording")}>
          {info ? (
            <div className="flex items-start gap-3 rounded-xl border border-border bg-card/50 px-3 py-2.5">
              <FileAudio className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <TruncatedText as="p" text={info.file_name} className="ui-section text-foreground" />
                <p className={hintClass}>
                  {formatDuration(info.duration_ms)} · {info.format} · {info.codec}
                  {info.has_video ? t("import.dialog.audioOfVideo") : ""} · {formatSize(info.size_bytes)}
                </p>
              </div>
              <Button size="sm" onClick={choose} ref={chooseRef}>
                {t("import.dialog.change")}
              </Button>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border px-3 py-4 text-center">
              <Button onClick={choose} ref={chooseRef} disabled={probing} aria-busy={probing}>
                {probing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <FileAudio className="h-3.5 w-3.5" aria-hidden="true" />}
                {probing ? t("import.dialog.reading") : t("import.dialog.choose")}
              </Button>
              <p className={cn(hintClass, "mt-2")}>{t("import.dialog.formats")}</p>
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
              {t("import.dialog.titleLabel")} <span className="font-normal text-muted-foreground">{t("import.dialog.optional")}</span>
            </label>
            <input
              id="import-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={info ? info.file_name.replace(/\.[^.]+$/, "") : t("import.dialog.titlePlaceholder")}
              className={fieldClass}
              aria-invalid={!!shown.title}
              aria-describedby={shown.title ? "import-title-error" : undefined}
            />
            {shown.title && (
              <p id="import-title-error" role="alert" className="ui-meta mt-1 text-destructive">
                {t("import.dialog.titleError", { error: shown.title, max: MAX_TITLE })}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="import-when" className={labelClass}>
              {t("import.dialog.recordedOn")}
            </label>
            <input id="import-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={fieldClass} aria-invalid={!!shown.when} aria-describedby="import-when-hint" />
            <p id="import-when-hint" className={cn(hintClass, "mt-1")}>
              {info ? (info.recorded_at_source === "metadata" ? t("import.dialog.whenFromFile") : t("import.dialog.whenFromSaved")) : t("import.dialog.whenFilled")}
            </p>
            {shown.when && (
              <p role="alert" className="ui-meta mt-1 text-destructive">
                {shown.when}
              </p>
            )}
          </div>
          <div>
            <span className={labelClass}>{t("import.dialog.workspace")}</span>
            <Select label={t("import.dialog.workspace")} value={workspaceId || null} onChange={setWorkspaceId} options={workspaceOptions} filterable={workspaceOptions.length > 6} />
            {shown.workspace && (
              <p role="alert" className="ui-meta mt-1 text-destructive">
                {shown.workspace}
              </p>
            )}
          </div>
          <div>
            <span className={labelClass}>{t("import.dialog.language")}</span>
            <Select label={t("import.dialog.languageOf")} value={language} onChange={setLanguage} options={languages} filterable />
            {shown.language && (
              <p role="alert" className="ui-meta mt-1 text-destructive">
                {shown.language}
              </p>
            )}
          </div>
        </div>

        <fieldset className="min-w-0">
          <legend className={labelClass}>{t("import.dialog.transcribeWith")}</legend>
          <ProviderRadioGroup name={t("import.dialog.transcribeWith")} options={options} value={providerKey} onChange={setProviderKey} />
          {nothingUsable && <p className={cn(hintClass, "mt-1.5")}>{t("import.dialog.nothingSetUp")}</p>}
          {provider?.uploads && (
            <p role="note" className="ui-meta mt-2 rounded-lg bg-accent/60 px-3 py-2 text-foreground">
              {t("import.dialog.sentTo", { names: uploadTargets([provider]) })}
            </p>
          )}
          {provider && !provider.uploads && (
            <p role="note" className={cn(hintClass, "mt-2")}>
              {t("import.dialog.staysHere")}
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
