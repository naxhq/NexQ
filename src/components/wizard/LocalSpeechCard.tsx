// The first choice on the speech step: turn speech into text on this PC (Parakeet), with the download
// right here (progress, cancel, try again). Choosing a model puts both sides on it.
import { useEffect, useMemo } from "react";
import { CheckCircle, Cpu, Download, RotateCcw, X } from "lucide-react";
import { useConfigStore } from "../../stores/configStore";
import { useSttSetupStore } from "../../stores/sttSetupStore";
import { ensureListening, isBusy, selectDownload, useLocalDownloadStore } from "../../stores/localDownloadStore";
import { FRESH_INSTALL_ENGINE, FRESH_INSTALL_MODEL } from "../../lib/freshInstall";
import { useT } from "../../i18n";
import { Button, HelpTip } from "../../ui";
import { cn } from "../../lib/utils";
import { radioArrowKeys } from "./radioKeys";

/** The smaller English model ("Parakeet 110M, English, 100 MB"). */
export const SMALL_MODEL = "parakeet-tdt-ctc-110m-int8";
export const LARGE_MODEL = FRESH_INSTALL_MODEL;

const MODELS = [
  { id: LARGE_MODEL, key: "large", fallbackMb: 465 },
  { id: SMALL_MODEL, key: "small", fallbackMb: 100 },
] as const;

const mb = (bytes: number) => Math.max(1, Math.round(bytes / (1024 * 1024)));

/** Which side(s) run on Parakeet right now. */
export function localSides(you: string | undefined, them: string | undefined): "both" | "you" | "them" | "none" {
  const y = you === FRESH_INSTALL_ENGINE;
  const t = them === FRESH_INSTALL_ENGINE;
  return y && t ? "both" : y ? "you" : t ? "them" : "none";
}

export function LocalSpeechCard() {
  const t = useT("wizard");
  const config = useConfigStore((s) => s.meetingAudioConfig);
  const setMeetingAudioConfig = useConfigStore((s) => s.setMeetingAudioConfig);
  const setActiveModelForEngine = useConfigStore((s) => s.setActiveModelForEngine);
  const engines = useSttSetupStore((s) => s.engines);
  const byKey = useLocalDownloadStore((s) => s.byKey);

  useEffect(() => {
    void ensureListening();
    void useSttSetupStore.getState().refresh();
  }, []);

  const used = localSides(config?.you.stt_provider, config?.them.stt_provider);
  // The model the person is looking at: the one a side already uses, else the recommended one.
  const configured = [config?.you, config?.them].find((p) => p?.stt_provider === FRESH_INSTALL_ENGINE)?.local_model_id;
  const modelId = MODELS.some((m) => m.id === configured) ? (configured as string) : LARGE_MODEL;

  const engine = engines?.find((e) => e.engine === FRESH_INSTALL_ENGINE);
  const info = engine?.models.find((m) => m.id === modelId);
  const downloaded = info?.is_downloaded ?? null; // null: not read yet
  const size = mb(info?.size_bytes ?? (MODELS.find((m) => m.id === modelId)?.fallbackMb ?? 465) * 1024 * 1024);
  const download = selectDownload(byKey, FRESH_INSTALL_ENGINE, modelId);
  const busy = isBusy(download);

  // A finished download: read the models again, so "needs setup" goes away everywhere.
  useEffect(() => {
    if (download.phase === "complete") void useSttSetupStore.getState().refresh();
  }, [download.phase]);

  const choose = useMemo(
    () => (id: string) => {
      const current = useConfigStore.getState().meetingAudioConfig;
      if (!current) return;
      setMeetingAudioConfig({
        ...current,
        you: { ...current.you, stt_provider: FRESH_INSTALL_ENGINE, local_model_id: id },
        them: { ...current.them, stt_provider: FRESH_INSTALL_ENGINE, local_model_id: id },
        preset_name: null,
      });
      setActiveModelForEngine(FRESH_INSTALL_ENGINE, id);
    },
    [setMeetingAudioConfig, setActiveModelForEngine],
  );

  const start = () => void useLocalDownloadStore.getState().start(FRESH_INSTALL_ENGINE, modelId);
  const cancel = () => void useLocalDownloadStore.getState().cancel(FRESH_INSTALL_ENGINE, modelId);
  const sizeLabel = `${size} MB`;
  const ready = downloaded === true || download.phase === "complete";

  let status: string | null = null;
  let tone: "ok" | "warn" | "plain" = "plain";
  if (ready) {
    status = t("stt.local.status.ready");
    tone = "ok";
  } else if (download.phase === "error") {
    status = download.message ? t("stt.local.status.failedReason", { reason: download.message }) : t("stt.local.status.failed");
    tone = "warn";
  } else if (download.phase === "cancelled") {
    status = t("stt.local.status.cancelled");
  } else if (download.phase === "starting") {
    status = t("stt.local.status.starting");
  } else if (download.phase === "verifying") {
    status = t("stt.local.status.verifying");
  } else if (download.phase === "extracting") {
    status = t("stt.local.status.extracting");
  } else if (downloaded === false && !busy) {
    status = t("stt.local.status.needsDownload");
  }

  return (
    <section
      aria-labelledby="wizard-local-heading"
      className={cn(
        "rounded-2xl border p-5 transition-colors",
        used === "both" ? "border-primary/50 bg-primary/5" : "border-border/40 bg-secondary/10",
      )}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Cpu className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="wizard-local-heading" className="text-base font-semibold text-foreground">
              {t("stt.local.heading")}
            </h3>
            <HelpTip label={t("stt.local.heading")} body={t("stt.local.help")} />
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t("stt.local.blurb")}</p>
        </div>
      </div>

      <div className="mt-4">
        <p id="wizard-local-models" className="mb-2 flex items-center text-xs font-medium text-foreground/80">
          {t("stt.local.modelsLabel")}
          <HelpTip label={t("stt.local.modelsLabel")} body={t("stt.local.modelsHelp")} className="ml-0.5" />
        </p>
        <div role="radiogroup" aria-labelledby="wizard-local-models" onKeyDown={radioArrowKeys} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {MODELS.map((m) => {
            const selected = modelId === m.id;
            return (
              <div key={m.id} data-help-row="" className={cn("flex items-start gap-1 rounded-xl border pr-1", selected ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border/40 hover:border-border/60")}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => choose(m.id)}
                  className="ui-focus min-w-0 flex-1 rounded-xl px-3.5 py-3 text-left outline-none"
                >
                  <span className="block text-sm font-medium text-foreground">
                    {t(`stt.local.model.${m.key}.name`)}
                    {m.key === "large" && (
                      <span className="ml-2 rounded-md bg-success/10 px-1.5 py-0.5 align-middle text-meta font-semibold text-success">{t("stt.local.recommended")}</span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{t(`stt.local.model.${m.key}.detail`)}</span>
                </button>
                <HelpTip label={t(`stt.local.model.${m.key}.name`)} body={t(`stt.local.model.${m.key}.help`)} className="mt-2" />
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {download.phase === "downloading" && (
          <div>
            <div
              role="progressbar"
              aria-label={t("stt.local.progressLabel")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(download.percent)}
              className="relative h-1.5 overflow-hidden rounded-full bg-muted"
            >
              <div className="absolute inset-y-0 left-0 rounded-full bg-primary transition-all duration-200" style={{ width: `${download.percent}%` }} />
            </div>
            <div className="mt-1 flex items-center justify-between text-meta text-muted-foreground">
              <span>{download.totalBytes > 0 ? t("stt.local.progress", { done: `${mb(download.downloadedBytes)} MB`, total: `${mb(download.totalBytes)} MB` }) : ""}</span>
              <span>{Math.round(download.percent)}%</span>
            </div>
          </div>
        )}
        {busy && download.phase !== "downloading" && (
          <div role="progressbar" aria-label={t("stt.local.progressLabel")} aria-busy="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-full rounded-full bg-primary/60" />
          </div>
        )}

        {status && (
          <p role="status" className={cn("flex items-center gap-1.5 text-xs leading-relaxed", tone === "ok" ? "text-success" : tone === "warn" ? "text-amber-700 dark:text-warning" : "text-muted-foreground")}>
            {tone === "ok" && <CheckCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            {status}
          </p>
        )}
        {download.cancelling && <p role="status" className="text-xs text-muted-foreground">{t("stt.local.status.cancelling")}</p>}
        {busy && <p className="text-meta text-muted-foreground">{t("stt.local.keepsGoing")}</p>}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {busy ? (
            <HelpedButton help={t("stt.local.cancelHelp")} name={t("stt.local.cancel")}>
              <Button variant="quiet" size="sm" onClick={cancel} disabled={download.cancelling}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                {t("stt.local.cancel")}
              </Button>
            </HelpedButton>
          ) : ready ? null : download.phase === "error" || download.phase === "cancelled" ? (
            <HelpedButton help={t("stt.local.retryHelp")} name={t("stt.local.retry")}>
              <Button variant="primary" size="sm" onClick={start}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {t("stt.local.retry")}
              </Button>
            </HelpedButton>
          ) : (
            <HelpedButton help={t("stt.local.downloadHelp")} name={t("stt.local.download", { size: sizeLabel })}>
              <Button variant="primary" size="sm" onClick={start} disabled={downloaded === null}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t("stt.local.download", { size: sizeLabel })}
              </Button>
            </HelpedButton>
          )}
          {used !== "both" && (
            <HelpedButton help={t("stt.local.useHelp")} name={t("stt.local.use")}>
              <Button variant="quiet" size="sm" onClick={() => choose(modelId)}>
                {t("stt.local.use")}
              </Button>
            </HelpedButton>
          )}
        </div>
        <p className="text-meta text-muted-foreground">{t(`stt.local.usedFor.${used}`)}</p>
      </div>
    </section>
  );
}

/** A button with its help right after it (hover help on actions: what it does, in one line). */
function HelpedButton({ help, name, children }: { help: string; name: string; children: React.ReactNode }) {
  return (
    <span data-help-row="" className="inline-flex items-center">
      {children}
      <HelpTip label={name} body={help} className="ml-0.5" />
    </span>
  );
}
