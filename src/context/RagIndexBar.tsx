import { useState, useEffect } from "react";
import { useRagStore } from "../stores/ragStore";
import { Loader2, Search, RefreshCw } from "lucide-react";
import { TestSearchDialog } from "./TestSearchDialog";
import { Tooltip } from "../ui";
import { useT } from "../i18n";

export function RagIndexBar() {
  const t = useT("context");
  const indexStatus = useRagStore((s) => s.indexStatus);
  const isIndexing = useRagStore((s) => s.isIndexing);
  const ragConfig = useRagStore((s) => s.ragConfig);
  const rebuildIndex = useRagStore((s) => s.rebuildIndex);
  const refreshIndexStatus = useRagStore((s) => s.refreshIndexStatus);
  const loadRagConfig = useRagStore((s) => s.loadRagConfig);

  const [showSearch, setShowSearch] = useState(false);

  useEffect(() => {
    refreshIndexStatus();
    loadRagConfig();
  }, [refreshIndexStatus, loadRagConfig]);

  const totalChunks = indexStatus?.total_chunks ?? 0;
  const topK = ragConfig?.top_k ?? 5;
  const avgChunkTokens = ragConfig?.chunk_size ?? 512;
  const estimatedTokens = topK * avgChunkTokens;

  return (
    <>
      <div className="flex items-center gap-2 rounded-xl border border-border/40 bg-secondary/20 px-3 py-2">
        <div className="flex-1 flex items-center gap-3 text-xs text-muted-foreground">
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary font-medium">
            {t("context.chunks", { count: totalChunks })}
          </span>
          <span>{t("context.rag.approxTokensPerQuery", { k: Math.round(estimatedTokens / 1000) })}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Tooltip content={t("context.rag.help.rebuild")}>
            <button
              onClick={() => rebuildIndex()}
              disabled={isIndexing}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isIndexing ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              {t("context.rag.rebuild")}
            </button>
          </Tooltip>
          <Tooltip content={t("context.rag.help.test")}>
            <button
              onClick={() => setShowSearch(true)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Search className="h-3 w-3" />
              {t("context.rag.test")}
            </button>
          </Tooltip>
        </div>
      </div>

      <TestSearchDialog isOpen={showSearch} onClose={() => setShowSearch(false)} />
    </>
  );
}
