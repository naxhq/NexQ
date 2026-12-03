import { useEffect, useRef, useState } from "react";
import { Check, MoreHorizontal } from "lucide-react";
import type { TalkingPoint } from "../lib/types";
import { useTalkingPointsStore, type SaveState } from "../stores/talkingPointsStore";
import { Button, HelpTip, Menu, Switch, Tooltip } from "../ui";
import { useT } from "../i18n";
import { DEFAULT_NOTE_TITLE, noteDisplayTitle } from "./noteTitle";
import { TipBody } from "./TipBody";
import { LazyRichEditor } from "./editor/LazyRichEditor";
import type { RichEditorHandle } from "./editor/RichEditor";
import { docToMarkdown } from "./doc/markdown";
import { cleanTitle, parseDoc } from "./doc/model";
import { saveExportFile } from "../lib/export";
import { cn } from "../lib/utils";
import "./noteEditor.css";

export function SaveStatus({
  state,
  error,
  onRetry,
  onResolve,
  onSeeBoth,
}: {
  state: SaveState | undefined;
  error?: string | null;
  onRetry: () => void;
  onResolve?: (which: "mine" | "theirs") => void;
  onSeeBoth?: () => void;
}) {
  const t = useT("talkingPoints");
  if (state === "conflict") {
    const b = "rounded-md px-1.5 py-0.5 font-medium underline underline-offset-2 outline-none hover:bg-accent ui-focus ui-r-md";
    return (
      <span className="ui-meta inline-flex flex-wrap items-center gap-2 text-destructive" role="alert">
        {t("conflict.changed")}
        <button type="button" className={b} onClick={() => onResolve?.("mine")}>
          {t("conflict.keepMine")}
        </button>
        <button type="button" className={b} onClick={() => onResolve?.("theirs")}>
          {t("conflict.useTheirs")}
        </button>
        {onSeeBoth && (
          <button type="button" className={b} onClick={onSeeBoth}>
            {t("conflict.seeBoth")}
          </button>
        )}
      </span>
    );
  }
  if (state === "failed") {
    return (
      <span className="ui-meta inline-flex flex-wrap items-center gap-2 text-destructive" role="alert">
        {error ? t("save.failedWith", { error }) : t("save.failed")}
        <button type="button" onClick={onRetry} className="rounded-md px-1.5 py-0.5 font-medium underline underline-offset-2 outline-none hover:bg-accent ui-focus ui-r-md">
          {t("save.tryNow")}
        </button>
      </span>
    );
  }
  const text = state === "saving" ? t("save.saving") : state === "dirty" ? t("save.unsaved") : t("save.saved");
  return (
    <span className="ui-meta text-muted-foreground" role="status" aria-live="polite">
      {text}
    </span>
  );
}

/**
 * The quiet save state for a dialog header. What went wrong with a failed save or a conflict, and what
 * to do about it, is drawn by the note itself (`SaveStatus`); the badge only says that it needs a look.
 */
export function SaveBadge({ noteId }: { noteId: string | null }) {
  const t = useT("talkingPoints");
  const state = useTalkingPointsStore((s) => (noteId ? s.saveState[noteId] : undefined));
  if (!noteId) return null;
  const bad = state === "failed" || state === "conflict";
  const text =
    state === "saving"
      ? t("save.saving")
      : state === "dirty"
        ? t("save.unsaved")
        : state === "failed"
          ? t("save.failedShort")
          : state === "conflict"
            ? t("save.needsLook")
            : t("save.saved");
  return (
    <span className={cn("ui-meta inline-flex items-center gap-1.5", bad ? "font-medium text-destructive" : "text-muted-foreground")} role="status" aria-live="polite">
      {state === "saving" ? (
        <span aria-hidden className="progress-breathe h-1.5 w-1.5 rounded-full bg-primary" />
      ) : state === "dirty" ? (
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-warning" />
      ) : bad ? (
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-destructive" />
      ) : (
        <Check className="h-3 w-3 text-success" aria-hidden />
      )}
      {text}
    </span>
  );
}

/** The name stored for a note nobody named yet (the store writes the same words). The field shows it as a placeholder. */
const DEFAULT_TITLE = DEFAULT_NOTE_TITLE;

/**
 * One note: a row with its title (a plain one-line field), the "Use as AI context" chip and the menu,
 * then the body, a writing surface of its own. The formatting bar belongs to the body only: it sits on
 * the body's top edge and the word count in its footer, both drawn by the editor into the two hosts
 * below, so they stay put while a long note scrolls.
 */
export function NoteEditorPane({ note, autoFocusTitle = false }: { note: TalkingPoint; autoFocusTitle?: boolean }) {
  const t = useT("talkingPoints");
  const edit = useTalkingPointsStore((s) => s.edit);
  const retry = useTalkingPointsStore((s) => s.retry);
  const setInContext = useTalkingPointsStore((s) => s.setInContext);
  const resolve = useTalkingPointsStore((s) => s.resolveConflict);
  const loadTheirs = useTalkingPointsStore((s) => s.loadTheirs);
  const theirs = useTalkingPointsStore((s) => s.theirs[note.id]);
  const [both, setBoth] = useState(false);
  const rev = useTalkingPointsStore((s) => s.docRev[note.id] ?? 0);
  const state = useTalkingPointsStore((s) => s.saveState[note.id]);
  const error = useTalkingPointsStore((s) => s.saveError[note.id]);
  // the default name shows as the placeholder: an untouched note invites a title instead of looking named
  const [title, setTitle] = useState(note.title === DEFAULT_TITLE ? "" : note.title);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ title, note });
  latest.current = { title, note };
  const [copied, setCopied] = useState(false);
  const [toolbarHost, setToolbarHost] = useState<HTMLElement | null>(null);
  const [footerHost, setFooterHost] = useState<HTMLElement | null>(null);
  const editorRef = useRef<RichEditorHandle | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTitle(note.title === DEFAULT_TITLE ? "" : note.title);
  }, [note.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (autoFocusTitle) titleRef.current?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const commitTitle = (value: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const clean = cleanTitle(value, DEFAULT_TITLE);
    if (clean !== note.title) edit(note.id, { title: clean });
  };
  // closing the dialog right after typing a title must not drop it
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      const { title: typed, note: n } = latest.current;
      const clean = cleanTitle(typed, DEFAULT_TITLE);
      if (clean !== n.title) useTalkingPointsStore.getState().edit(n.id, { title: clean });
    },
    [],
  );

  const markdown = () => docToMarkdown(parseDoc(note.doc_json));
  const trouble = state === "failed" || state === "conflict";

  return (
    <section aria-label={t("pane.editing", { title: noteDisplayTitle(note.title, t) })} className="flex min-h-0 flex-1 flex-col gap-3">
      {/* the note's own row: its title, whether the AI may draw on it, and its menu. The title is plain text. */}
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <input
          ref={titleRef}
          type="text"
          value={title}
          maxLength={160}
          aria-label={t("pane.titleField")}
          placeholder={t("pane.untitledPlaceholder")}
          onChange={(e) => {
            setTitle(e.target.value);
            if (timer.current) clearTimeout(timer.current);
            const v = e.target.value;
            timer.current = setTimeout(() => commitTitle(v), 600);
          }}
          onBlur={(e) => commitTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              editorRef.current?.focus();
            }
          }}
          className="tp-field h-12 min-w-[12rem] flex-1 basis-[14rem] rounded-xl px-4 text-[1.5rem] font-semibold leading-tight tracking-tight text-foreground outline-none placeholder:font-medium placeholder:text-muted-foreground"
        />
        <div
          data-tp-context=""
          className={cn(
            "inline-flex h-9 shrink-0 items-center gap-0.5 rounded-lg border pl-3 pr-1 transition-colors",
            note.in_context ? "border-primary/50 bg-primary/10" : "border-border bg-muted/40",
          )}
        >
          <Switch
            className="items-center gap-2 [&>button]:mt-0"
            checked={note.in_context}
            onChange={(v) => void setInContext(note.id, v)}
            label={<span className={cn("font-medium", note.in_context && "text-primary-text")}>{t("pane.useAsContext")}</span>}
          />
          <HelpTip label={t("pane.contextInfoLabel")}>{t("pane.contextInfo")}</HelpTip>
        </div>
        <Menu
          label={t("pane.moreMenu")}
          align="end"
          items={[
            {
              id: "export",
              label: t("pane.exportMarkdown"),
              onSelect: () => void saveExportFile({ defaultName: noteDisplayTitle(note.title, t), extension: "md", filterLabel: "Markdown", content: markdown() }),
            },
            {
              id: "copy",
              label: copied ? t("pane.copied") : t("pane.copyMarkdown"),
              onSelect: () => {
                void navigator.clipboard?.writeText(markdown()).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                });
              },
            },
          ]}
          renderTrigger={(props) => (
            <Tooltip content={<TipBody name={t("pane.moreMenu")} help={t("help.moreMenu")} />}>
              <Button variant="ghost" size="sm" {...props} aria-label={t("pane.moreMenu")} className="h-9 w-9 shrink-0 px-0">
                <MoreHorizontal className="h-4 w-4" aria-hidden />
              </Button>
            </Tooltip>
          )}
        />
      </div>
      {trouble && (
        <div className="shrink-0 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2">
          <SaveStatus
            state={state}
            error={error}
            onRetry={() => retry(note.id)}
            onResolve={(w) => void resolve(note.id, w)}
            onSeeBoth={() => {
              setBoth((v) => !v);
              void loadTheirs(note.id);
            }}
          />
          {state === "conflict" && both && (
            <p className="ui-body mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted p-2.5" aria-label={t("conflict.theirVersion")}>
              {theirs ? theirs.plain_text || t("conflict.empty") : t("conflict.loadingTheirs")}
            </p>
          )}
        </div>
      )}
      {/* the body: its formatting bar on its top edge (it stays while the text scrolls), the text, the count */}
      <div role="group" aria-label={t("pane.body")} data-tp-body="" className="tp-field flex min-h-[14rem] min-w-0 flex-1 flex-col overflow-hidden rounded-xl">
        <div data-tp-toolbar-dock="" className="tp-body-band shrink-0 border-b border-border">
          <div ref={setToolbarHost} className="min-h-[2.75rem] min-w-0" />
        </div>
        <div data-tp-scroll="" className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-[46rem] flex-col px-5 py-5 sm:px-8">
            <LazyRichEditor
              docJson={note.doc_json}
              resetKey={`${note.id}:${rev}`}
              ariaLabel={t("pane.textOf", { title: noteDisplayTitle(note.title, t) })}
              toolbarHost={toolbarHost}
              footerHost={footerHost}
              handleRef={editorRef}
              onChange={(doc) => edit(note.id, { doc })}
            />
            {/* the empty page below the text is still the page: a click there puts the caret at the end */}
            <div
              aria-hidden
              className="min-h-16 flex-1 cursor-text"
              onMouseDown={(e) => {
                e.preventDefault();
                editorRef.current?.focus();
              }}
            />
          </div>
        </div>
        <footer ref={setFooterHost} className="tp-body-band flex min-h-9 shrink-0 items-center border-t border-border px-5 py-2 sm:px-8" />
      </div>
    </section>
  );
}
