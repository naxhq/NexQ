import { useCallback, useEffect, useRef, useState } from "react";
import { FilePlus2, Loader2 } from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { addFilesToWorkspace, SUPPORTED_EXTENSIONS, supportedPaths } from "../workspace/addMaterial";
import { cn } from "../lib/utils";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { HelpTip } from "../ui";
import i18n, { useT } from "../i18n";

/** `paths`: what is being dragged over the window (Tauri says so when the drag enters it). */
type DragState = { dragging: boolean; paths: string[] };

/**
 * Files dropped on the window, from Tauri's own drag-drop event. (The browser's
 * `File.path` is empty in WebView2, so the old drop zone never received a path.)
 * Paths arrive whole; unsupported ones are reported, not silently dropped.
 */
export function useTauriFileDrop(
  onPaths: (paths: string[], skipped: string[]) => void,
  enabled = true,
): DragState {
  const [dragging, setDragging] = useState(false);
  const [paths, setPaths] = useState<string[]>([]);
  const handler = useRef(onPaths);
  handler.current = onPaths;

  useEffect(() => {
    if (!enabled) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    import("@tauri-apps/api/webview")
      .then(({ getCurrentWebview }) =>
        getCurrentWebview().onDragDropEvent((event) => {
          const p = event.payload;
          if (p.type === "enter") {
            setDragging(true);
            setPaths(p.paths);
          } else if (p.type === "over") setDragging(true);
          else if (p.type === "leave") {
            setDragging(false);
            setPaths([]);
          } else if (p.type === "drop") {
            setDragging(false);
            setPaths([]);
            const { ok, skipped } = supportedPaths(p.paths);
            handler.current(ok, skipped);
          }
        }),
      )
      .then((fn) => {
        if (cancelled) fn();
        else stop = fn;
      })
      .catch(() => {
        /* no Tauri (browser preview): browsing still works */
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [enabled]);

  return { dragging, paths };
}

/**
 * What to do about the first file that could not be read, when the backend's
 * error is one we know (by its code).
 */
function failureHint(first?: string | FirstFailure): string | null {
  // A plain string has no code, so no hint: the hints follow the code of the error, never its English text.
  if (!first || typeof first === "string") return null;
  if (first.code === "app.busy") return i18n.t("context:context.upload.restartHint");
  if (first.code === "library.parserStopped" && first.kind === "PDF") return i18n.t("context:context.upload.pdfHint");
  return null;
}

/** The first file that could not be read: its text and, when the backend sent one, its code (see `AddResult`). */
type FirstFailure = { error?: string; code?: string; kind?: string };

/** Says what a drop or a pick did, in one line (null when nothing needs saying). */
export function describeAdd(added: number, failed: number, skipped: number, firstError?: string | FirstFailure): string | null {
  const parts: string[] = [];
  if (failed > 0) parts.push(i18n.t("context:context.upload.failed", { count: failed }));
  if (skipped > 0) parts.push(i18n.t("context:context.upload.skipped", { count: skipped }));
  if (parts.length === 0) return added > 0 ? null : i18n.t("context:context.upload.nothingAdded");
  const text = parts.length === 2 ? i18n.t("context:context.upload.pair", { first: parts[0], second: parts[1] }) : parts[0];
  const summary = i18n.t("context:context.upload.sentence", { text });
  const hint = failed > 0 ? failureHint(firstError) : null;
  return hint ? i18n.t("context:context.upload.withHint", { summary, hint }) : summary;
}

/**
 * "Choose files": adds PDF, text, Markdown, Word and Excel files to the workspace
 * (library and workspace together). Dropping files on the window does the same
 * (see `useTauriFileDrop`, wired where the window's content lives).
 */
export function FileUpload({ workspaceId: given, className, compact = false }: { workspaceId?: string; className?: string; compact?: boolean }) {
  const t = useT("context");
  const openId = useWorkspaceStore((s) => s.openId);
  const workspaceId = given ?? openId;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const browse = useCallback(async () => {
    setMessage(null);
    try {
      const selected = await open({
        multiple: true,
        filters: [{ name: t("context.upload.filterName"), extensions: [...SUPPORTED_EXTENSIONS] }],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      const { ok, skipped } = supportedPaths(paths);
      setBusy(true);
      const result = await addFilesToWorkspace(ok, workspaceId);
      setMessage(describeAdd(result.added, result.failed.length, skipped.length, result.failed[0]));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [workspaceId, t]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(t);
  }, [message]);

  const hint = t("context.upload.hint");
  return (
    <div className={cn("w-full", className)}>
      <div className={compact ? "flex items-center gap-1" : undefined}>
        <button
          type="button"
          onClick={browse}
          disabled={busy}
          aria-busy={busy}
          className={cn(
            "ui-body flex w-full items-center gap-2 rounded-lg border border-dashed border-border text-left text-muted-foreground outline-none transition-colors hover:border-foreground/30 hover:bg-accent/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-60",
            compact ? "min-w-0 flex-1 px-2.5 py-1.5" : "px-3 py-2.5",
          )}
        >
          {busy ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /> : <FilePlus2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
          <span className="min-w-0">
            <span className="block font-medium text-foreground">{busy ? t("context.upload.adding") : t("context.upload.choose")}</span>
            {!compact && <span className="ui-meta block">{hint}</span>}
          </span>
        </button>
        {compact && <HelpTip label={t("context.upload.aboutAdding")}>{hint}</HelpTip>}
      </div>
      {message && (
        <p role="status" className="ui-meta mt-1.5 text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  );
}
