import { Suspense, useEffect, useState } from "react";
import { CheckCircle2, FlaskConical, Loader2, TriangleAlert, Zap } from "lucide-react";
import { lazyNamed } from "../lib/lazyNamed";
import { Button, Tooltip } from "../ui";
import { useT } from "../i18n";

const TestSearchDialog = lazyNamed(() => import("../context/TestSearchDialog"), "TestSearchDialog");
import { getIndexStatus } from "../lib/ipc";
import { RecapRetry, type RecapFailed } from "./RecapRetry";
import { useConfigStore } from "../stores/configStore";
import { useContextStore } from "../stores/contextStore";
import { useRagStore } from "../stores/ragStore";
import { cn } from "../lib/utils";
import { IndexingNote } from "./IndexingNote";
import type { IndexProgress } from "./libraryStatus";

/**
 * Knowledge base actions, as the old dashboard had them: build or update,
 * rebuild when settings changed, test a search, and the "indexing a file"
 * line. Only with the local knowledge base on. Folders keep themselves up to date.
 */
export function LibraryFooter({ workspaceId, progress }: { workspaceId: string; progress?: IndexProgress | null }) {
  const t = useT("workspace");
  const contextStrategy = useConfigStore((s) => s.contextStrategy);
  const resources = useContextStore((s) => s.resources);
  const indexStatus = useRagStore((s) => s.indexStatus);
  const indexStale = useRagStore((s) => s.indexStale);
  const isAutoIndexing = useRagStore((s) => s.isAutoIndexing);
  const rebuildIndex = useRagStore((s) => s.rebuildIndex);
  const [rag, setRag] = useState<"idle" | "updating" | "done">("idle");
  const [testing, setTesting] = useState(false);
  const [recapFailed, setRecapFailed] = useState<RecapFailed>(null);
  // Where recaps are expected, say when some failed (read again when an index run ends).
  const running = !!progress;
  const [retried, setRetried] = useState(false);
  useEffect(() => {
    let live = true;
    getIndexStatus(workspaceId)
      .then((s) => {
        if (!live) return;
        setRecapFailed(s?.ai_recaps_failed ?? null);
        if (s?.ai_recaps_failed) setRetried(true);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [workspaceId, running]);

  const update = async () => {
    setRag("updating");
    try {
      await rebuildIndex();
      setRag("done");
      setTimeout(() => setRag("idle"), 3000);
    } catch {
      setRag("idle");
    }
  };

  const ragOn = resources.length > 0 && contextStrategy === "local_rag";
  if (!ragOn && !progress && !recapFailed && !retried) return null;

  const hasIndex = (indexStatus?.total_chunks ?? 0) > 0;
  const label = indexStale ? t("footer.rebuild") : !hasIndex ? t("footer.build") : t("footer.update");
  const labelHelp = indexStale ? t("help.rebuildIndex") : !hasIndex ? t("help.buildIndex") : t("help.updateIndex");
  const Icon = indexStale ? TriangleAlert : !hasIndex ? Zap : CheckCircle2;

  return (
    <div className="space-y-0.5 border-t border-border px-3 py-1.5" role="group" aria-label={t("footer.group")}>
      <div className="px-2.5">
        <IndexingNote workspaceId={workspaceId} progress={progress ?? null} compact />
      </div>
      <RecapRetry workspaceId={workspaceId} failed={recapFailed} onChange={(f) => setRecapFailed(f)} compact />
      {ragOn && rag === "idle" && (
        <Tooltip content={labelHelp}>
          <Button variant="ghost" size="sm" onClick={update} className={cn("w-full justify-start", indexStale && "text-warning hover:text-warning")}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </Button>
        </Tooltip>
      )}
      {rag === "updating" && (
        <p role="status" className="ui-body flex items-center gap-2 px-2.5 py-1.5 text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          {t("footer.building")}
        </p>
      )}
      {rag === "done" && (
        <p role="status" className="ui-body flex items-center gap-2 px-2.5 py-1.5 text-success">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {t("footer.updated")}
        </p>
      )}
      {ragOn && isAutoIndexing && rag === "idle" && (
        <p role="status" className="ui-meta flex items-center gap-2 px-2.5 text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          {t("footer.indexingFile")}
        </p>
      )}
      {ragOn && hasIndex && rag !== "updating" && (
        <Tooltip content={t("help.testSearch")}>
          <Button variant="ghost" size="sm" onClick={() => setTesting(true)} className="w-full justify-start">
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            {t("footer.testSearch")}
          </Button>
        </Tooltip>
      )}
      {testing && (
        <Suspense fallback={null}>
          <TestSearchDialog isOpen onClose={() => setTesting(false)} />
        </Suspense>
      )}
    </div>
  );
}
