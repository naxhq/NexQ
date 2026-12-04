import { useEffect, useId, useMemo, useState } from "react";
import { Button, ConfirmDialog, Dialog, Select, Switch } from "../../ui";
import { sttLanguageOptions } from "../../lib/sttLanguages";
import { listImportProviders, startRetranscribe } from "../../lib/ipc";
import type { ImportProviderOption, RetranscribeInfo } from "../../lib/types";
import { messageOf } from "../../lib/plainError";
import { useConfigStore } from "../../stores/configStore";
import { showToast } from "../../stores/toastStore";
import { ProviderRadioGroup } from "../import/ProviderRadioGroup";
import { chooseProvider, optionKey, uploadTargets } from "../import/importForm";
import { hintClass } from "../../workspace/styles";
import { retranscribeReason } from "./versionText";
import { intlLocale, useLanguage, useT } from "../../i18n";

interface Props {
  open: boolean;
  onClose: () => void;
  meetingId: string;
  info: RetranscribeInfo | null;
  /** The job was queued (the versions list shows it while it works). */
  onStarted: () => void;
  /** The meeting is kept out of AI: a cloud speech service gets its recording only after the person says yes. */
  aiPrivate?: boolean;
}

/**
 * "Transcribe again": the saved recording goes through speech-to-text once more, with a provider the user
 * picks (one for each side of a recording that kept them apart). The result is a new transcript beside the
 * old one; nothing changes until the user switches to it.
 */
export function RetranscribeDialog({ open, onClose, meetingId, info, onStarted, aiPrivate = false }: Props) {
  const t = useT("meetingTranscript");
  const sharedLanguage = useConfigStore((s) => s.sttLanguage);
  const saved = useConfigStore((s) => s.importProvider);
  const them = useConfigStore((s) => s.meetingAudioConfig?.them ?? null);
  const [language, setLanguage] = useState("auto");
  const [options, setOptions] = useState<ImportProviderOption[]>([]);
  const [themKey, setThemKey] = useState<string | null>(null);
  const [youKey, setYouKey] = useState<string | null>(null);
  const [separate, setSeparate] = useState(false);
  const [starting, setStarting] = useState(false);
  /** The question for a private meeting is open (this dialog waits, hidden, so only one window is on screen). */
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uid = useId();

  const split = info?.layout === "split";

  useEffect(() => {
    if (!open) return;
    setLanguage(sharedLanguage || "auto");
    setSeparate(false);
    setStarting(false);
    setAsking(false);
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

  const uiLanguage = useLanguage();
  const languages = useMemo(() => sttLanguageOptions(intlLocale(uiLanguage)), [uiLanguage]);
  const them_ = options.find((o) => optionKey(o) === themKey) ?? null;
  const you_ = separate ? options.find((o) => optionKey(o) === youKey) ?? null : them_;
  const nothingUsable = options.length > 0 && options.every((o) => !o.available);
  const unavailable = retranscribeReason(info);
  const uploadsTo = uploadTargets([them_, split ? you_ : null]);
  const uploads = uploadsTo !== "";
  const canStart = !!them_ && !!you_ && !unavailable && !starting;

  const submit = () => {
    if (aiPrivate && uploads) setAsking(true);
    else void start(false);
  };

  const start = async (confirmed: boolean) => {
    if (!them_ || !you_) return;
    setAsking(false);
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
        ...(confirmed ? { confirm_private: true } : {}),
      });
      showToast(t("retranscribe.started"), "info");
      onStarted();
      onClose();
    } catch (e) {
      setError(messageOf(e));
      setStarting(false);
    }
  };

  return (
    <>
    <Dialog
      open={open && !asking}
      onClose={onClose}
      dismissible={!starting}
      size="lg"
      title={t("retranscribe.title")}
      description={t("retranscribe.description")}
      footer={
        <>
          <Button onClick={onClose} disabled={starting}>
            {t("retranscribe.cancel")}
          </Button>
          <Button variant="primary" onClick={submit} disabled={!canStart}>
            {t("retranscribe.action")}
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
          <span className="ui-meta mb-1 block font-medium text-muted-foreground">{t("retranscribe.language")}</span>
          <Select label={t("retranscribe.languageLabel")} value={language} onChange={setLanguage} options={languages} filterable disabled={!!unavailable} />
        </div>

        <fieldset className="min-w-0" disabled={!!unavailable}>
          <legend className="ui-meta mb-1 font-medium text-muted-foreground">{split && separate ? t("retranscribe.legendOthers") : t("retranscribe.legendAll")}</legend>
          <ProviderRadioGroup name={split && separate ? t("retranscribe.legendOthers") : t("retranscribe.legendAll")} options={options} value={themKey} onChange={setThemKey} />
        </fieldset>

        {split && (
          <div>
            <Switch checked={separate} onChange={setSeparate} label={t("retranscribe.separateLabel")} description={t("retranscribe.separateDescription")} disabled={!!unavailable} />
            {separate && (
              <fieldset className="mt-3 min-w-0">
                <legend className="ui-meta mb-1 font-medium text-muted-foreground">{t("retranscribe.legendMine")}</legend>
                <ProviderRadioGroup name={t("retranscribe.legendMine")} options={options} value={youKey} onChange={setYouKey} />
              </fieldset>
            )}
          </div>
        )}
        {info && !split && !unavailable && (
          <p id={`${uid}-mixed`} role="note" className="ui-meta rounded-lg bg-accent/60 px-3 py-2 text-foreground">
            {t("retranscribe.mixedNote")}
          </p>
        )}

        {nothingUsable && <p className={hintClass}>{t("retranscribe.nothingUsable")}</p>}
        {uploads && (
          <p role="note" className="ui-meta rounded-lg bg-accent/60 px-3 py-2 text-foreground">
            {t("retranscribe.uploadNote", { target: uploadsTo })}
          </p>
        )}
        {!uploads && them_ && (
          <p role="note" className={hintClass}>
            {t("retranscribe.localNote")}
          </p>
        )}
        {error && (
          <p role="alert" className="ui-body text-destructive">
            {error}
          </p>
        )}
      </div>
    </Dialog>
    <ConfirmDialog
      open={open && asking}
      title={t("meeting:container.privateAsk.speech.title")}
      body={t("meeting:container.privateAsk.speech.body", { service: uploadsTo })}
      confirmLabel={t("meeting:container.privateAsk.speech.confirm")}
      cancelLabel={t("meeting:container.privateAsk.cancel")}
      onConfirm={() => void start(true)}
      onCancel={() => setAsking(false)}
    />
    </>
  );
}
