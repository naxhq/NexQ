import { useState } from "react";
import { FileText, X, RefreshCw } from "lucide-react";
import type { ContextResource, RagIndexStatus } from "../lib/types";
import { useConfigStore } from "../stores/configStore";
import { useRagStore } from "../stores/ragStore";
import { rebuildFileIndex } from "../lib/ipc";
import { showToast } from "../stores/toastStore";
import { Tooltip } from "../ui";
import i18n, { formatNumber, useT } from "../i18n";
import { TruncatedText } from "../ui/TruncatedText";

interface ResourceCardProps {
  resource: ContextResource;
  onRemove: (id: string) => void;
}

export function ResourceCard({ resource, onRemove }: ResourceCardProps) {
  const t = useT("context");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const contextStrategy = useConfigStore((s) => s.contextStrategy);
  const indexStatus = useRagStore((s) => s.indexStatus);
  const [isReindexing, setIsReindexing] = useState(false);

  const handleReindex = async () => {
    setIsReindexing(true);
    try {
      await rebuildFileIndex(resource.id);
      showToast(t("context.resource.reindexed", { name: resource.name }), "success");
      useRagStore.getState().refreshIndexStatus();
    } catch (e) {
      console.error("Failed to re-index:", e);
      showToast(t("context.resource.reindexFailed"), "error");
    } finally {
      setIsReindexing(false);
    }
  };

  const typeConfig = getTypeConfig(resource.file_type);

  const handleRemoveClick = () => {
    if (confirmRemove) {
      onRemove(resource.id);
      setConfirmRemove(false);
    } else {
      setConfirmRemove(true);
      setTimeout(() => setConfirmRemove(false), 3000);
    }
  };

  // Determine index badge for RAG mode
  const isRagActive = contextStrategy === "local_rag";
  const fileIndexStatus = getFileIndexBadge(resource, isRagActive, indexStatus);

  return (
    <div className="group relative flex items-start gap-3 rounded-xl border border-border/40 bg-secondary/20 p-3.5 transition-colors hover:bg-secondary/40">
      {/* File type icon */}
      <div
        className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: `${typeConfig.color}15` }}
      >
        <FileText className="h-4 w-4" style={{ color: typeConfig.color }} />
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        {/* File name + badges */}
        <div className="flex items-center gap-2">
          <TruncatedText text={resource.name} className="text-sm font-medium text-foreground" />
          <span
            className="flex-shrink-0 rounded-full px-2 py-0.5 text-meta font-medium uppercase"
            style={{
              backgroundColor: `${typeConfig.color}15`,
              color: typeConfig.color,
            }}
          >
            {resource.file_type}
          </span>
          {/* RAG index badge */}
          {fileIndexStatus && (
            <span
              className={`flex-shrink-0 rounded-full px-2 py-0.5 text-meta font-medium ${fileIndexStatus.className}`}
            >
              {fileIndexStatus.label}
            </span>
          )}
        </div>

        {/* Meta row */}
        <div className="mt-1.5 flex items-center gap-3 text-xs text-muted-foreground">
          <span>{formatFileSize(resource.size_bytes)}</span>
          <span className="rounded-full bg-muted/40 px-2 py-0.5">
            {t("context.resource.approxTokens", { amount: formatTokenCount(resource.token_count) })}
          </span>
          {isRagActive && resource.chunk_count != null && resource.chunk_count > 0 && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary">
              {t("context.chunks", { count: resource.chunk_count })}
            </span>
          )}
        </div>

        {/* Preview snippet */}
        {resource.preview && (
          <TruncatedText as="p" text={resource.preview} lines={2} className="mt-1.5 text-xs text-muted-foreground" />
        )}
      </div>

      {/* Re-index button (RAG mode) */}
      {isRagActive && (
        <Tooltip content={t("context.resource.help.reindex")}>
          <button
            onClick={handleReindex}
            disabled={isReindexing}
            aria-label={t("context.resource.reindex")}
            className="flex-shrink-0 rounded-lg p-1.5 text-muted-foreground/60 transition-colors hover:bg-primary/10 hover:text-primary opacity-0 group-hover:opacity-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isReindexing ? "animate-spin" : ""}`} />
          </button>
        </Tooltip>
      )}

      {/* Remove button */}
      <Tooltip content={confirmRemove ? t("context.resource.confirmRemove") : t("context.resource.help.remove")}>
        <button
          onClick={handleRemoveClick}
          aria-label={confirmRemove ? t("context.resource.confirmRemove") : t("context.resource.remove")}
          className={`flex-shrink-0 rounded-lg p-1.5 transition-colors ${
            confirmRemove
              ? "bg-destructive/10 text-destructive hover:bg-destructive/20"
              : "text-muted-foreground/60 hover:bg-destructive/10 hover:text-destructive opacity-0 group-hover:opacity-100"
          }`}
        >
          <X className="h-4 w-4" />
        </button>
      </Tooltip>
    </div>
  );
}

function getFileIndexBadge(
  _resource: ContextResource,
  isRagActive: boolean,
  indexStatus: RagIndexStatus | null,
): { label: string; className: string } | null {
  if (!isRagActive) return null;

  const hasChunks = (indexStatus?.total_chunks ?? 0) > 0;
  const indexedFiles = indexStatus?.indexed_files ?? 0;
  const totalFiles = indexStatus?.total_files ?? 0;

  if (!hasChunks) {
    // No index built yet
    return {
      label: i18n.t("context:context.resource.badge.new"),
      className: "bg-info/10 text-info",
    };
  }

  if (indexedFiles >= totalFiles && totalFiles > 0) {
    // All files indexed — every resource is covered
    return {
      label: i18n.t("context:context.resource.badge.indexed"),
      className: "bg-success/10 text-success",
    };
  }

  // Index exists but not all files covered
  return {
    label: i18n.t("context:context.resource.badge.notIndexed"),
    className: "bg-warning/10 text-warning",
  };
}

function getTypeConfig(fileType: string): { color: string } {
  switch (fileType) {
    case "pdf":
      return { color: "hsl(var(--warning))" };
    case "md":
      return { color: "hsl(var(--info))" };
    case "docx":
      return { color: "hsl(var(--primary))" };
    case "txt":
    default:
      return { color: "hsl(var(--muted-foreground))" };
  }
}

const ONE_DECIMAL = { minimumFractionDigits: 1, maximumFractionDigits: 1 };

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return i18n.t("context:context.units.bytes", { value: formatNumber(bytes) });
  if (bytes < 1024 * 1024) return i18n.t("context:context.units.kilobytes", { value: formatNumber(bytes / 1024, ONE_DECIMAL) });
  return i18n.t("context:context.units.megabytes", { value: formatNumber(bytes / (1024 * 1024), ONE_DECIMAL) });
}

function formatTokenCount(count: number): string {
  if (count >= 1000) {
    return i18n.t("context:context.units.thousand", { value: formatNumber(count / 1000, ONE_DECIMAL) });
  }
  return formatNumber(count);
}
