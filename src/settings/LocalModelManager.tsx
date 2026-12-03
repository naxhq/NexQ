// Model download/management UI for local STT engines.
// Tracks active model, auto-activates on first download, supports Set Active.

import { useState, useEffect } from "react";
import {
  HardDrive,
  Download,
  Trash2,
  CheckCircle,
  Loader2,
  X,
  Star,
  CircleDot,
  FilePlus2,
  FolderPlus,
} from "lucide-react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useModelDownload } from "../hooks/useModelDownload";
import { useConfigStore } from "../stores/configStore";
import { listLocalSTTEngines, deleteLocalSTTModel, importCustomSTTModel } from "../lib/ipc";
import type { LocalSTTEngineInfo, LocalSTTModelInfo } from "../lib/types";
import { arrangeModels, idleLabel, liveDisabledReason, MODEL_IDLE_MINUTES } from "../lib/modelPicker";
import { showToast } from "../stores/toastStore";
import { useSttSetupStore } from "../stores/sttSetupStore";
import { whisperLiveLabel, whisperTooSlowForLive } from "../lib/whisperLive";
import { useMeetingStore } from "../stores/meetingStore";
import { useT } from "../i18n";
import { HelpTip, SettingRow, Select, Tooltip } from "../ui";
import { ModelDetails } from "./ModelDetails";
import { ModelPickerToolbar } from "./ModelPickerToolbar";
import { ModelSpeedCheck } from "./ModelSpeedCheck";

interface LocalModelManagerProps {
  compact?: boolean;
  /** If set, only show this engine's models (e.g. "sherpa_onnx") */
  engineFilter?: string;
  /**
   * Where the chosen model will run. "live" (the default: every picker in Settings is for a side
   * of a meeting) shows Files-only models disabled, with the reason.
   */
  context?: "live" | "files";
}

export function LocalModelManager({ compact, engineFilter, context = "live" }: LocalModelManagerProps) {
  const t = useT("models");
  const [engines, setEngines] = useState<LocalSTTEngineInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [checkRunning, setCheckRunning] = useState(false);
  const inMeeting = useMeetingStore((s) => s.activeMeeting !== null || s.meetingStarting);
  const pickerPrefs = useConfigStore((s) => s.modelPickerPrefs);
  const setPickerPrefs = useConfigStore((s) => s.setModelPickerPrefs);
  const idleMinutes = useConfigStore((s) => s.modelIdleMinutes);
  const setIdleMinutes = useConfigStore((s) => s.setModelIdleMinutes);
  const { downloads, startDownload, cancelDownload } = useModelDownload();
  const activeWhisperModel = useConfigStore((s) => s.activeWhisperModel);
  const setActiveWhisperModel = useConfigStore((s) => s.setActiveWhisperModel);
  const activeModelPerEngine = useConfigStore((s) => s.activeModelPerEngine);
  const setActiveModelForEngine = useConfigStore((s) => s.setActiveModelForEngine);

  async function loadEngines() {
    setLoading(true);
    try {
      const data = await listLocalSTTEngines();
      setEngines(data);
      // The footer and the settings show "needs setup" from the same list.
      useSttSetupStore.getState().setEngines(data);
      return data;
    } catch (err) {
      console.error("Failed to load local STT engines:", err);
      return [];
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEngines();
  }, []);

  // When a download completes: reload engines, auto-activate if no active model for that engine
  useEffect(() => {
    const completed = Object.entries(downloads).find(
      ([, d]) => d.status === "complete"
    );
    if (completed) {
      loadEngines().then((data) => {
        for (const engine of data) {
          const engineActiveModel = activeModelPerEngine[engine.engine];
          if (!engineActiveModel) {
            const firstDownloaded = engine.models.find(
              (m) =>
                !m.id.startsWith("binary-") &&
                m.is_downloaded &&
                (context !== "live" || liveDisabledReason(m) === null)
            );
            if (firstDownloaded) {
              setActiveModelForEngine(engine.engine, firstDownloaded.id);
              // Keep legacy field in sync for whisper_cpp
              if (engine.engine === "whisper_cpp") {
                setActiveWhisperModel(firstDownloaded.id);
              }
              showToast(`Model "${firstDownloaded.name}" activated for ${engine.name}`, "success");
            }
          }
        }
      });
    }
  }, [downloads]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {t("manager.loading")}
      </div>
    );
  }

  const filteredEngines = engineFilter
    ? engines.filter((e) => e.engine === engineFilter)
    : engines;
  const allModels = filteredEngines.flatMap((e) => e.models);
  const shownCount = filteredEngines.reduce(
    (n, e) => n + arrangeModels(e.models, pickerPrefs).length,
    0
  );

  async function addModel(directory: boolean) {
    let picked: string | string[] | null;
    try {
      picked = await openDialog({
        multiple: false,
        directory,
        title: directory ? "Choose the folder with the ONNX model" : "Choose a whisper.cpp model file",
        filters: directory ? undefined : [{ name: "whisper.cpp model (ggml .bin)", extensions: ["bin"] }],
      });
    } catch (err) {
      setImportError(String(err));
      return;
    }
    const path = Array.isArray(picked) ? picked[0] : picked;
    if (!path) return;
    setImporting(true);
    setImportError(null);
    try {
      const added = await importCustomSTTModel(path);
      showToast(
        `Added "${added.name}" (${added.live ? "Live" : "Files only"}). ${
          added.live ? "Activate it to use it in meetings." : "It reads recordings; it cannot be used live."
        }`,
        "success"
      );
      await loadEngines();
    } catch (err) {
      setImportError(typeof err === "string" ? err : err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-4">
      {!compact && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Tooltip content={inMeeting ? t("manager.notInMeeting") : t("manager.addFileHelp")}>
              <span className="inline-flex">
              <button
                type="button"
                onClick={() => addModel(false)}
                disabled={importing || inMeeting || checkRunning}
                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-meta font-medium text-primary hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {importing ? <Loader2 className="h-3 w-3 animate-spin" /> : <FilePlus2 className="h-3 w-3" />}
                {t("manager.addFile")}
              </button>
              </span>
            </Tooltip>
            <Tooltip content={inMeeting ? t("manager.notInMeeting") : t("manager.addFolderHelp")}>
              <span className="inline-flex">
              <button
                type="button"
                onClick={() => addModel(true)}
                disabled={importing || inMeeting || checkRunning}
                className="inline-flex items-center gap-1 rounded-md bg-accent px-2 py-1 text-meta font-medium text-foreground hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FolderPlus className="h-3 w-3" />
                {t("manager.addFolder")}
              </button>
              </span>
            </Tooltip>
            {importing && (
              <span className="text-meta text-muted-foreground" role="status">
                {t("manager.testing")}
              </span>
            )}
          </div>
          {importError && (
            <div role="alert" className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/5 px-2.5 py-1.5 text-meta text-red-500">
              <span className="min-w-0 flex-1">{importError}</span>
              <Tooltip content={t("manager.dismissHelp")}>
                <button type="button" onClick={() => setImportError(null)} aria-label={t("manager.dismiss")} className="shrink-0 hover:text-red-400">
                  <X className="h-3 w-3" />
                </button>
              </Tooltip>
            </div>
          )}
          <ModelPickerToolbar
            models={allModels}
            prefs={pickerPrefs}
            onChange={setPickerPrefs}
            shown={shownCount}
          />
        </div>
      )}
      {filteredEngines.map((engine) => (
        <div key={engine.engine}>
          {!compact && !engineFilter && (
            <div className="mb-2">
              <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <HardDrive className="h-3.5 w-3.5" />
                {engine.name}
              </h4>
              <p className="text-meta text-muted-foreground mt-0.5">
                {engine.description}
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            {(compact ? engine.models : arrangeModels(engine.models, pickerPrefs)).map((model) => {
              const downloadKey = `${model.engine}:${model.id}`;
              const progress = downloads[downloadKey];
              const isDownloading =
                progress?.status === "downloading" ||
                progress?.status === "verifying" ||
                progress?.status === "extracting";
              // Per-engine active model: check if THIS model is active for THIS engine
              const isActive = (activeModelPerEngine[model.engine] ?? activeWhisperModel) === model.id;

              return (
                <ModelRow
                  key={model.id}
                  model={model}
                  isActive={isActive}
                  isDownloading={isDownloading}
                  progress={progress}
                  compact={compact}
                  disabledReason={context === "live" ? liveDisabledReason(model) : null}
                  checkBusy={checkRunning || importing}
                  onCheckBusy={setCheckRunning}
                  onDownload={() => startDownload(model.engine, model.id)}
                  onCancel={() => cancelDownload(model.engine, model.id)}
                  onDelete={async () => {
                    try {
                      await deleteLocalSTTModel(model.engine, model.id);
                      if (isActive) {
                        setActiveModelForEngine(model.engine, null);
                        if (model.engine === "whisper_cpp") setActiveWhisperModel(null);
                      }
                      showToast(`Deleted ${model.name}`, "success");
                      loadEngines();
                    } catch (err) {
                      showToast(`Failed to delete: ${err}`, "error");
                    }
                  }}
                  onSetActive={() => {
                    setActiveModelForEngine(model.engine, model.id);
                    // Keep legacy field in sync for whisper_cpp
                    if (model.engine === "whisper_cpp") setActiveWhisperModel(model.id);
                    showToast(`Activated "${model.name}" for ${engine.name}`, "success");
                  }}
                />
              );
            })}
          </div>
        </div>
      ))}

      {!compact && (
        <SettingRow
          label={t("manager.idle.label")}
          description={t("manager.idle.description")}
          help={{ body: t("manager.idle.help") }}
        >
          <Select
            label={t("manager.idle.label")}
            value={String(idleMinutes)}
            onChange={(v) => setIdleMinutes(Number(v) as typeof idleMinutes)}
            options={MODEL_IDLE_MINUTES.map((minutes) => ({ value: String(minutes), label: idleLabel(minutes) }))}
          />
        </SettingRow>
      )}
    </div>
  );
}

/** Check if any whisper model is downloaded. Used by other components.
 *  Re-fetches whenever activeWhisperModel changes (e.g., after download + auto-activate). */
export function useWhisperModelReady(): {
  anyDownloaded: boolean;
  activeModel: string | null;
  activeModelName: string | null;
  loading: boolean;
} {
  const [engines, setEngines] = useState<LocalSTTEngineInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const activeWhisperModel = useConfigStore((s) => s.activeWhisperModel);

  useEffect(() => {
    setLoading(true);
    listLocalSTTEngines()
      .then(setEngines)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [activeWhisperModel]); // re-fetch when active model changes

  const whisperEngine = engines.find((e) => e.engine === "whisper_cpp");
  const anyDownloaded =
    whisperEngine?.models.some((m) => m.is_downloaded) ?? false;
  const activeModelInfo = whisperEngine?.models.find(
    (m) => m.id === activeWhisperModel && m.is_downloaded
  );

  return {
    anyDownloaded,
    activeModel: activeModelInfo ? activeWhisperModel : null,
    activeModelName: activeModelInfo?.name ?? null,
    loading,
  };
}

/** Check if a specific local engine has at least one model downloaded.
 *  Used to gate availability of sherpa_onnx, ort_streaming in dropdowns. */
export function useLocalEngineReady(engineId: string): {
  ready: boolean;
  hasModels: boolean;
  hasBinary: boolean;
} {
  const [engines, setEngines] = useState<LocalSTTEngineInfo[]>([]);
  useEffect(() => {
    listLocalSTTEngines().then(setEngines).catch(() => {});
  }, []);

  const engine = engines.find((e) => e.engine === engineId);
  if (!engine) return { ready: false, hasModels: false, hasBinary: false };

  const hasBinary = true; // No separate binary needed for any engine
  // A Files-only model (one the user added) cannot run a live side, so it does not make the provider ready.
  const hasModels = engine.models.some(
    (m) => !m.id.startsWith("binary-") && m.is_downloaded && liveDisabledReason(m) === null
  );

  const ready = hasModels;

  return { ready, hasModels, hasBinary };
}

// ── Model Row ──

function ModelRow({
  model,
  isActive,
  isDownloading,
  progress,
  compact,
  onDownload,
  onCancel,
  onDelete,
  onSetActive,
  disabledReason,
  checkBusy,
  onCheckBusy,
}: {
  /** Why this model cannot be chosen where the list is used (Files only in a live picker). */
  disabledReason?: string | null;
  /** A model check or import is running somewhere in the list. */
  checkBusy?: boolean;
  onCheckBusy?: (busy: boolean) => void;
  model: LocalSTTModelInfo;
  isActive: boolean;
  isDownloading: boolean;
  progress?: {
    percent: number;
    status: string;
    downloaded_bytes: number;
    total_bytes: number;
  };
  compact?: boolean;
  onDownload: () => void;
  onCancel: () => void;
  onDelete: () => void;
  onSetActive: () => void;
}) {
  const t = useT("models");
  const sizeLabel = formatSize(model.size_bytes);
  const liveLabel = model.engine === "whisper_cpp" ? whisperLiveLabel(model.id) : null;

  return (
    <div
      className={`rounded-lg border px-3 py-2 transition-all ${
        isActive
          ? "border-primary/40 bg-primary/5"
          : "border-border/30 hover:border-border/50"
      }`}
    >
      <div className="flex items-center gap-2">
        {/* Model info */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-foreground truncate">
              {compact ? model.id : model.name}
            </span>
            {/int8/i.test(model.id + model.name) && <HelpTip term="int8" label="int8" />}
            {isActive && (
              <span className="shrink-0 rounded bg-primary/20 px-1.5 py-0.5 text-meta font-semibold text-primary">
                {t("manager.active")}
              </span>
            )}
            {model.custom && (
              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-meta font-semibold text-foreground/70">
                {t("manager.yours")}
              </span>
            )}
          </div>
          {!compact && (
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-meta text-muted-foreground">
                {sizeLabel}
              </span>
              {!model.custom && <RatingBadge label={t("manager.ratingAccuracy")} help={t("manager.ratingAccuracyHelp")} value={model.accuracy_rating} max={5} />}
              {!model.custom && <RatingBadge label={t("manager.ratingSpeed")} help={t("manager.ratingSpeedHelp")} value={model.speed_rating} max={5} />}
              {liveLabel && (
                <span className="text-meta text-muted-foreground">{liveLabel}</span>
              )}
            </div>
          )}
          {!compact && model.info && <ModelDetails info={model.info} tooSlowForLive={model.engine === "whisper_cpp" && whisperTooSlowForLive(model.id)} />}
          {!compact && disabledReason && (
            <p className="mt-0.5 text-meta text-muted-foreground" data-testid="model-disabled-reason">
              {disabledReason}
            </p>
          )}
          {!compact && model.is_downloaded && model.can_check_speed !== false && (
            <ModelSpeedCheck
              engine={model.engine}
              modelId={model.id}
              busyElsewhere={checkBusy}
              onBusyChange={onCheckBusy}
            />
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 shrink-0">
          {isDownloading ? (
            <Tooltip content={t("manager.cancelHelp")}>
              <button
                onClick={onCancel}
                aria-label={t("manager.cancel")}
                className="rounded-md p-1.5 text-muted-foreground hover:text-red-500 hover:bg-red-500/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </Tooltip>
          ) : model.is_downloaded ? (
            <>
              {!isActive && (
                <Tooltip content={disabledReason ?? t("manager.activateHelp")}>
                  <span className="inline-flex">
                  <button
                    onClick={onSetActive}
                    disabled={!!disabledReason}
                    aria-label={t("manager.activate")}
                    className="inline-flex items-center gap-1 rounded-md bg-accent px-2 py-1 text-meta font-medium text-foreground hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-accent disabled:hover:text-foreground"
                  >
                    <CircleDot className="h-3 w-3" />
                    {compact ? "" : t("manager.activate")}
                  </button>
                  </span>
                </Tooltip>
              )}
              {isActive && (
                <CheckCircle className="h-3.5 w-3.5 text-success" />
              )}
              <Tooltip content={model.custom ? t("manager.removeCustomHelp") : t("manager.deleteHelp")}>
                <button
                  onClick={onDelete}
                  className="rounded-md p-1.5 text-muted-foreground hover:text-red-500 hover:bg-red-500/10"
                  aria-label={model.custom ? t("manager.removeCustom") : t("manager.delete")}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </Tooltip>
            </>
          ) : (
            <Tooltip content={t("manager.downloadHelp")}>
              <button
                onClick={onDownload}
                aria-label={t("manager.download")}
                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-meta font-medium text-primary hover:bg-primary/20"
              >
                <Download className="h-3 w-3" />
                {compact ? "" : t("manager.download")}
              </button>
            </Tooltip>
          )}
        </div>
      </div>

      {/* Download progress bar */}
      {isDownloading && progress && (
        <div className="mt-1.5">
          <div className="relative h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-primary transition-all duration-200"
              style={{ width: `${Math.min(progress.percent, 100)}%` }}
            />
          </div>
          <div className="mt-0.5 flex items-center justify-between text-meta text-muted-foreground">
            <span>
              {progress.status === "extracting"
                ? "Extracting..."
                : progress.status === "verifying"
                  ? "Verifying..."
                  : `${formatSize(progress.downloaded_bytes)} / ${formatSize(progress.total_bytes)}`}
            </span>
            <span>{Math.round(progress.percent)}%</span>
          </div>
        </div>
      )}
    </div>
  );
}

function RatingBadge({ label, help, value, max }: { label: string; help: string; value: number; max: number }) {
  return (
    <Tooltip content={help}>
      <span className="inline-flex items-center gap-0.5 text-meta text-muted-foreground">
        {label}:
        {Array.from({ length: max }, (_, i) => (
          <Star
            key={i}
            className={`h-2 w-2 ${
              i < value ? "fill-amber-400 text-amber-400" : "text-muted-foreground/50"
            }`}
          />
        ))}
      </span>
    </Tooltip>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}
