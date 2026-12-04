// OPUS-MT model download/management UI for the Translation settings panel.
// Shows available language pairs with download, activate, and delete controls.

import { useState, useEffect, useCallback } from "react";
import {
  Download,
  Trash2,
  CheckCircle,
  Loader2,
  X,
  Zap,
  HardDrive,
  Globe,
} from "lucide-react";
import { useModelDownload } from "../hooks/useModelDownload";
import { useT } from "../i18n";
import { Tooltip } from "../ui";
import {
  listOpusMtModels,
  downloadOpusMtModel,
  deleteOpusMtModel,
  activateOpusMtModel,
  cancelOpusMtDownload,
} from "../lib/ipc";
import { useTranslationStore } from "../stores/translationStore";
import type { OpusMtModelStatus } from "../lib/types";
import { showToast } from "../stores/toastStore";
import { TruncatedText } from "../ui/TruncatedText";

export function OpusMtModelManager({ onModelsChanged }: { onModelsChanged?: (models?: OpusMtModelStatus[]) => void }) {
  const t = useT("models");
  const [models, setModels] = useState<OpusMtModelStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterLang, setFilterLang] = useState("all");
  const { downloads } = useModelDownload();
  const setStoreProvider = useTranslationStore((s) => s.setProvider);
  const setTargetLang = useTranslationStore((s) => s.setTargetLang);
  const setSourceLang = useTranslationStore((s) => s.setSourceLang);

  const loadModels = useCallback(async () => {
    try {
      const data = await listOpusMtModels();
      setModels(data);
      return data;
    } catch (err) {
      console.error("Failed to load OPUS-MT models:", err);
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  // Reload on download completion, show errors as toasts
  useEffect(() => {
    for (const [key, d] of Object.entries(downloads)) {
      if (!key.startsWith("opus_mt:")) continue;
      if (d.status === "complete") {
        loadModels();
      } else if (d.status === "error") {
        const modelId = key.replace("opus_mt:", "");
        showToast(t("opus.downloadFailedFor", { model: modelId }), "error");
      }
    }
  }, [downloads, loadModels, t]);

  const handleDownload = useCallback(
    async (modelId: string) => {
      try {
        await downloadOpusMtModel(modelId);
      } catch (err: any) {
        const msg = typeof err === "string" ? err : err?.message ?? t("opus.unknownError");
        showToast(t("opus.downloadFailed", { message: msg }), "error");
      }
    },
    [t]
  );

  const handleCancel = useCallback(
    async (modelId: string) => {
      try {
        await cancelOpusMtDownload(modelId);
      } catch (err) {
        console.error("Failed to cancel download:", err);
      }
    },
    []
  );

  const handleDelete = useCallback(
    async (modelId: string) => {
      try {
        await deleteOpusMtModel(modelId);
        showToast(t("opus.deleted"), "success");
        const fresh = await loadModels();
        onModelsChanged?.(fresh);
      } catch (err: any) {
        showToast(t("opus.deleteFailed", { error: String(err) }), "error");
      }
    },
    [loadModels, t]
  );

  const handleActivate = useCallback(
    async (modelId: string) => {
      try {
        // Activate the model and set OPUS-MT as the active provider (backend handles both)
        await activateOpusMtModel(modelId);
        setStoreProvider("opus-mt");

        // Update source/target language to match the activated model
        const model = models.find((m) => m.definition.model_id === modelId);
        if (model) {
          setSourceLang(model.definition.source_lang);
          setTargetLang(model.definition.target_lang);
        }

        showToast(t("opus.activated"), "success");
        const fresh = await loadModels();
        onModelsChanged?.(fresh);
      } catch (err: any) {
        showToast(t("opus.activationFailed", { error: String(err) }), "error");
      }
    },
    [loadModels, setStoreProvider, t]
  );

  // Get unique source languages for filter
  const sourceLanguages = (() => {
    const langs = new Map<string, string>();
    for (const m of models) {
      langs.set(m.definition.source_lang, m.definition.source_name);
    }
    return Array.from(langs.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  })();

  const filteredModels =
    filterLang === "all"
      ? models
      : models.filter((m) => m.definition.source_lang === filterLang);

  const activeModel = models.find((m) => m.is_active);
  const downloadedCount = models.filter((m) => m.is_downloaded).length;

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {t("opus.loading")}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border/30 bg-card/50 p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-sm font-semibold text-primary/80">{t("opus.title")}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t("opus.count", { downloaded: downloadedCount, total: models.length })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Tooltip content={t("opus.filterHelp")}>
            <select
              value={filterLang}
              onChange={(e) => setFilterLang(e.target.value)}
              aria-label={t("opus.filter")}
              className="rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-primary focus:outline-none cursor-pointer"
            >
              <option value="all">{t("opus.allLanguages")}</option>
              {sourceLanguages.map(([code, name]) => (
                <option key={code} value={code}>
                  {t("opus.fromLanguage", { language: name })}
                </option>
              ))}
            </select>
          </Tooltip>
        </div>
      </div>

      {/* Active model banner */}
      {activeModel && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-success/20 bg-success/5 px-3 py-2">
          <CheckCircle className="h-3.5 w-3.5 text-success shrink-0" />
          <span className="text-xs font-medium text-success">
            {t("opus.activeBanner", { name: activeModel.definition.display_name })}
          </span>
        </div>
      )}

      {/* Model list */}
      <div className="space-y-1.5 max-h-[320px] overflow-y-auto pr-1">
        {filteredModels.map((model) => {
          const downloadKey = `opus_mt:${model.definition.model_id}`;
          const downloadProgress = downloads[downloadKey];
          const isDownloading =
            downloadProgress &&
            (downloadProgress.status === "downloading" ||
              downloadProgress.status === "extracting" ||
              downloadProgress.status === "verifying");

          return (
            <ModelRow
              key={model.definition.model_id}
              model={model}
              isDownloading={!!isDownloading}
              progress={downloadProgress}
              onDownload={() => handleDownload(model.definition.model_id)}
              onCancel={() => handleCancel(model.definition.model_id)}
              onDelete={() => handleDelete(model.definition.model_id)}
              onActivate={() => handleActivate(model.definition.model_id)}
            />
          );
        })}
      </div>

      {filteredModels.length === 0 && (
        <p className="py-4 text-center text-xs text-muted-foreground">
          {t("opus.none")}
        </p>
      )}
    </div>
  );
}

function ModelRow({
  model,
  isDownloading,
  progress,
  onDownload,
  onCancel,
  onDelete,
  onActivate,
}: {
  model: OpusMtModelStatus;
  isDownloading: boolean;
  progress?: { percent: number; status: string };
  onDownload: () => void;
  onCancel: () => void;
  onDelete: () => void;
  onActivate: () => void;
}) {
  const t = useT("models");
  const def = model.definition;
  const sizeMB = Math.round(def.size_bytes / 1_000_000);

  return (
    <div
      className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
        model.is_active
          ? "border-success/30 bg-success/5"
          : model.is_downloaded
          ? "border-border/40 bg-card/30"
          : "border-border/20 bg-transparent"
      }`}
    >
      {/* Language pair */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <Globe className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        <div className="min-w-0">
          <TruncatedText as="p" text={def.display_name} className="text-xs font-medium text-foreground" />
          <p className="text-meta text-muted-foreground/60">
            {t("opus.size", { size: sizeMB })}
          </p>
        </div>
      </div>

      {/* Progress bar during download */}
      {isDownloading && progress && (
        <div className="flex items-center gap-2 min-w-[120px]">
          <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${Math.min(progress.percent, 100)}%` }}
            />
          </div>
          <span className="text-meta text-muted-foreground tabular-nums w-8 text-right">
            {Math.round(progress.percent)}%
          </span>
          <Tooltip content={t("opus.cancelHelp")}>
            <button
              onClick={onCancel}
              aria-label={t("opus.cancel")}
              className="p-0.5 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </Tooltip>
        </div>
      )}

      {/* Status badge + actions */}
      {!isDownloading && (
        <div className="flex items-center gap-1.5 shrink-0">
          {model.is_active && (
            <span className="inline-flex items-center gap-1 rounded-full border border-success/20 bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">
              <CheckCircle className="h-2.5 w-2.5" />
              {t("manager.active")}
            </span>
          )}

          {model.is_downloaded && !model.is_active && (
            <Tooltip content={t("opus.setActiveHelp")}>
              <button
                onClick={onActivate}
                aria-label={t("opus.setActive")}
                className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2 py-1 text-[10px] font-medium text-primary hover:bg-primary/10 transition-colors cursor-pointer"
              >
                <Zap className="h-2.5 w-2.5" />
                {t("manager.activate")}
              </button>
            </Tooltip>
          )}

          {!model.is_downloaded && (
            <Tooltip content={t("opus.downloadHelp")}>
              <button
                onClick={onDownload}
                aria-label={t("opus.download")}
                className="inline-flex items-center gap-1 rounded-md border border-border/50 bg-background px-2 py-1 text-[10px] font-medium text-foreground hover:bg-accent transition-colors cursor-pointer"
              >
                <Download className="h-2.5 w-2.5" />
                {t("manager.download")}
              </button>
            </Tooltip>
          )}

          {model.is_downloaded && (
            <Tooltip content={t("opus.deleteHelp")}>
              <button
                onClick={onDelete}
                aria-label={t("opus.delete")}
                className="p-1 text-muted-foreground/50 hover:text-destructive transition-colors cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </Tooltip>
          )}
        </div>
      )}
    </div>
  );
}
