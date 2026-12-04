import { useEffect, useRef, useState } from "react";
import { Dialog, Button } from "../ui";
import { addWorkspaceItem, getWorkspaceNote, listLibrary } from "../lib/ipc";
import { messageOf } from "../lib/plainError";
import { codedField } from "../lib/codedText";
import i18n, { useT } from "../i18n";
import { useWorkspaceStore } from "../stores/workspaceStore";
import type { LibraryItem, SkippedFile, WorkspaceItem } from "../lib/types";
import { NOTE_TITLE_MAX, addPastedText, deriveNoteTitle, saveNoteEdit } from "./addMaterial";
import { readableName } from "./libraryStatus";
import { KIND_LOOK, libraryKindOf } from "./libraryKinds";
import { fieldClass, hintClass, labelClass } from "./styles";
import { TruncatedText } from "../ui/TruncatedText";

/** A note being edited: the library item and the title it shows now. */
export interface NoteTarget {
  item: Pick<WorkspaceItem, "kind" | "ref_id" | "label">;
  title: string;
}

/**
 * Paste text and it becomes a note of this workspace; open a note and it is the same dialog to
 * change it. The title follows the first line of the text until the person writes their own.
 */
export function NoteDialog({ workspaceId, open, onClose, note }: { workspaceId: string; open: boolean; onClose: () => void; note?: NoteTarget | null }) {
  const t = useT("workspace");
  const editing = !!note;
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(note?.title ?? "");
    setTitleTouched(!!note);
    setText("");
    setBusy(false);
    setError(null);
    if (!note) return;
    let live = true;
    setLoading(true);
    getWorkspaceNote(note.item.ref_id)
      .then((n) => {
        if (!live) return;
        setTitle(n.title);
        setText(n.text);
      })
      .catch((e) => live && setError(messageOf(e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [open, note]);

  const suggested = deriveNoteTitle(text);
  const shownTitle = titleTouched ? title : suggested;
  const canSave = !!text.trim() && !busy && !loading;

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    setError(null);
    try {
      if (note) await saveNoteEdit(workspaceId, note.item, shownTitle, text);
      else await addPastedText(workspaceId, shownTitle, text);
      onClose();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      title={editing ? t("note.editTitle") : t("note.addTitle")}
      description={editing ? t("note.editDescription") : t("note.addDescription")}
      initialFocusRef={editing ? bodyRef : titleRef}
      dismissible={!busy}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" onClick={save} disabled={!canSave}>
            {busy ? t("instructions.saving") : editing ? t("note.save") : t("note.add")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="note-title" className={labelClass}>
            {t("note.titleLabel")}
          </label>
          <input
            id="note-title"
            ref={titleRef}
            value={shownTitle}
            onChange={(e) => {
              setTitle(e.target.value);
              setTitleTouched(true);
            }}
            maxLength={NOTE_TITLE_MAX}
            placeholder={t("note.untitled")}
            className={fieldClass}
          />
          {!editing && !titleTouched && <p className={`${hintClass} mt-1`}>{t("note.titleHint")}</p>}
        </div>
        <div>
          <label htmlFor="note-body" className={labelClass}>
            {t("note.textLabel")}
          </label>
          <textarea
            id="note-body"
            ref={bodyRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={9}
            disabled={loading}
            placeholder={loading ? t("note.opening") : undefined}
            className={`${fieldClass} resize-y`}
          />
        </div>
        {error && (
          <p role="alert" className="ui-body text-destructive">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** "Acme, Biology": the names of the workspaces that use it, never their ids. */
export function usedIn(ids: string[], workspaces: Array<{ id: string; name: string }>): string {
  const names = ids.map((id) => workspaces.find((w) => w.id === id)?.name).filter((n): n is string => !!n);
  if (names.length === 0) return i18n.t("workspace:fromLibrary.anotherWorkspace");
  return names.length <= 3 ? names.join(", ") : i18n.t("workspace:fromLibrary.andMore", { names: names.slice(0, 3).join(", "), n: names.length - 3 });
}

/** "Add from library": things already in the library that this workspace doesn't use yet. */
export function FromLibraryDialog({ workspaceId, open, onClose }: { workspaceId: string; open: boolean; onClose: () => void }) {
  const t = useT("workspace");
  const refresh = useWorkspaceStore((s) => s.refresh);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = (i: Pick<LibraryItem, "kind" | "ref_id">) => `${i.kind}:${i.ref_id}`;

  useEffect(() => {
    if (!open) return;
    setItems(null);
    setPicked(new Set());
    setError(null);
    setBusy(false);
    let live = true;
    listLibrary()
      .then((all) => live && setItems(all.filter((i) => !i.workspace_ids.includes(workspaceId))))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [open, workspaceId]);

  const add = async () => {
    if (!items || picked.size === 0) return;
    setBusy(true);
    setError(null);
    try {
      for (const item of items.filter((i) => picked.has(key(i)))) {
        await addWorkspaceItem(workspaceId, item.kind, item.ref_id);
      }
      await refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      title={t("fromLibrary.title")}
      description={t("fromLibrary.description")}
      dismissible={!busy}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" onClick={add} disabled={busy || picked.size === 0}>
            {picked.size > 0 ? t("fromLibrary.addCount", { n: picked.size }) : t("fromLibrary.add")}
          </Button>
        </>
      }
    >
      {items === null && !error && <p className="ui-body text-muted-foreground">{t("fromLibrary.looking")}</p>}
      {items && items.length === 0 && <p className="ui-body text-muted-foreground">{t("fromLibrary.allAdded")}</p>}
      {items && items.length > 0 && (
        <ul className="max-h-72 space-y-0.5 overflow-y-auto" aria-label={t("library.items")}>
          {items.map((i) => {
            const k = key(i);
            const on = picked.has(k);
            return (
              <li key={k}>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-accent">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      setPicked((cur) => {
                        const next = new Set(cur);
                        if (on) next.delete(k);
                        else next.add(k);
                        return next;
                      })
                    }
                    className="mt-1 h-3.5 w-3.5 accent-[hsl(var(--primary))]"
                  />
                  <span className="min-w-0">
                    <TruncatedText text={readableName(i.kind, i.ref_id, i.name)} className="ui-body block font-medium text-foreground" />
                    <span className={`${hintClass} block`}>
                      {i.unfiled
                        ? t("fromLibrary.kindNotIn", { kind: KIND_LOOK[libraryKindOf(i)].word })
                        : t("fromLibrary.kindUsedIn", { kind: KIND_LOOK[libraryKindOf(i)].word, where: usedIn(i.workspace_ids, workspaces) })}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="ui-body mt-2 text-destructive">
          {error}
        </p>
      )}
    </Dialog>
  );
}

/** The files the index left out of a folder, each with its reason (too large, a secret-looking name, hidden, over the limit). */
export function SkippedFilesDialog({ folder, files, onClose }: { folder: string; files: SkippedFile[]; onClose: () => void }) {
  const t = useT("workspace");
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("skipped.title", { folder })}
      description={t("skipped.description")}
      footer={
        <Button onClick={onClose}>{t("common.close")}</Button>
      }
    >
      <ul aria-label={t("skipped.label")} className="max-h-72 divide-y divide-border overflow-y-auto">
        {files.map((f) => (
          <li key={f.path} className="py-2">
            <p className="ui-body break-all text-foreground">{f.path}</p>
            <p className={hintClass}>{codedField(f, "reason")}</p>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
