import type { FolderIndexInfo, WorkspaceItem } from "../lib/types";
import { formatTokens } from "../voiceprint";
import i18n from "../i18n";
import { useContextStore } from "../stores/contextStore";
import { useSourcesStore } from "../stores/sourcesStore";

/** `detail` of a document whose text is still being read (the context list says `loading`). */
export const READING = "reading";

/** `detail` of a tool that needs signing in first (the backend sends the word, the window says it). */
export const NEEDS_SIGN_IN = "needs_sign_in";

export type StatusTone = "ok" | "busy" | "warn" | "error" | "quiet";

export interface ItemStatus {
  text: string;
  tone: StatusTone;
}

/** A folder updated this recently says "Updated just now". */
export const JUST_NOW_MS = 90_000;

export interface IndexProgress {
  done: number;
  total: number;
}

/**
 * One line of words for a library row's state. Colour is never the only cue:
 * every state has its own text (indexed, indexing n of m, missing, off, needs
 * your OK).
 */
export function itemStatus(item: WorkspaceItem, progress?: IndexProgress | null, folder?: FolderIndexInfo | null, now: number = Date.now()): ItemStatus {
  switch (item.status) {
    case "missing":
      return { text: item.detail ? i18n.t("workspace:status.missingDetail", { detail: item.detail }) : i18n.t("workspace:status.missing"), tone: "error" };
    case "off":
      return { text: i18n.t("workspace:status.off"), tone: "warn" };
    case "error":
      return { text: item.detail === NEEDS_SIGN_IN ? i18n.t("workspace:status.needsSignIn") : (item.detail ?? i18n.t("workspace:status.unreadable")), tone: "error" };
    case "indexing":
      if (item.detail === READING) return { text: i18n.t("workspace:status.reading"), tone: "busy" };
      return {
        text: progress && progress.total > 0 ? i18n.t("workspace:status.indexingOf", { done: progress.done, total: progress.total }) : i18n.t("workspace:status.indexing"),
        tone: "busy",
      };
    default:
      break;
  }
  if (item.kind === "folder") {
    // A folder in the Library is used as it is, and kept up to date by itself.
    if (folder && folder.indexed_at && now - folder.indexed_at < JUST_NOW_MS) return { text: i18n.t("workspace:status.updatedJustNow"), tone: "ok" };
    if (folder && folder.files > 0) return { text: i18n.t("workspace:status.indexedFiles", { count: folder.files }), tone: "ok" };
    return { text: i18n.t("workspace:status.indexed"), tone: "ok" };
  }
  if (item.kind === "server") return { text: i18n.t("workspace:status.ready"), tone: "ok" };
  return { text: item.tokens ? i18n.t("workspace:status.readyTokens", { tokens: formatTokens(item.tokens) }) : i18n.t("workspace:status.ready"), tone: "ok" };
}

/** Pinned first, then documents, folders, servers; by name inside a group. */
export function sortItems(items: WorkspaceItem[]): WorkspaceItem[] {
  const order = { document: 0, folder: 1, server: 2 } as const;
  const label = (i: WorkspaceItem) => (i.label ?? i.name).toLowerCase();
  return [...items].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || order[a.kind] - order[b.kind] || label(a).localeCompare(label(b)),
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A name a person can read. When the backend could only say the id (a folder or
 * tool whose record is gone from the saved sources), the label or path from the
 * sources, or the document's own name, is used instead, and failing that a plain word.
 */
export function readableName(kind: WorkspaceItem["kind"], refId: string, name: string): string {
  if (name && name !== refId && !UUID.test(name)) return name;
  if (kind === "document") {
    const doc = useContextStore.getState().resources.find((r) => r.id === refId);
    if (doc?.name) return doc.name;
  } else {
    const cfg = useSourcesStore.getState().config;
    if (kind === "folder") {
      const f = cfg.notes_folders.find((x) => x.id === refId);
      if (f) return f.label || f.path;
    } else {
      const sv = cfg.mcp_servers.find((x) => x.id === refId);
      if (sv) return sv.label;
    }
  }
  return kind === "folder" ? i18n.t("workspace:status.folderRemoved") : kind === "server" ? i18n.t("workspace:status.toolRemoved") : i18n.t("workspace:status.documentRemoved");
}

/** What the user calls it: their label, else the name (never an id). */
export function itemTitle(item: Pick<WorkspaceItem, "label" | "name"> & Partial<Pick<WorkspaceItem, "kind" | "ref_id">>): string {
  return item.label?.trim() || (item.kind && item.ref_id ? readableName(item.kind, item.ref_id, item.name) : item.name);
}
