import { useEffect, useRef, useState } from "react";
import { BookmarkPlus, Check, Copy, ListPlus, RefreshCw } from "lucide-react";
import { Dialog, Button, Tooltip, buttonClasses } from "../../ui";
import i18n, { formatNumber, useT } from "../../i18n";
import { KeyActionTip } from "../../launcher/KeyActionTip";
import { addAnswerToInstructions, saveAnswerToLibrary } from "../../lib/ipc";
import type { WorkspaceMessage } from "../../lib/types";
import { showToast } from "../../stores/toastStore";
import { useWorkspaceStore } from "../../stores/workspaceStore";
import { cn } from "../../lib/utils";
import { ModelPicker, PickerCaret } from "./ModelPicker";
import { DOCUMENT_CAP, INSTRUCTION_CAP, describeRemoved, hiddenCount, sanitizeDocumentText, sanitizeInstructionText, stripHidden } from "./instructionText";
import type { ModelChoice } from "./models";
import { plainError } from "../../lib/plainError";


/** The answer without its `[S1]` tags, for copying and for saving. */
export function plainAnswer(content: string): string {
  return stripHidden(content).replace(/\s?\[S\d+(?:\s*,\s*S\d+)*\]/g, "").trim();
}

function titleFrom(question: string): string {
  const one = question.replace(/\s+/g, " ").trim();
  return one.length > 60 ? `${one.slice(0, 59).trimEnd()}…` : one || i18n.t("chat:answer.defaultTitle");
}

/**
 * Copy, ask another model, save to the library, add to the instructions. Each says what it
 * did (a toast, or "Copied" in place) and what went wrong when it didn't.
 */
export function AnswerActions({
  workspaceId,
  message,
  question,
  busy,
  current,
  onRetryWith,
  onOpenSettings,
}: {
  workspaceId: string;
  message: WorkspaceMessage;
  question: string;
  busy: boolean;
  current: { provider: string; model: string } | null;
  onRetryWith: (choice: ModelChoice) => void;
  onOpenSettings: () => void;
}) {
  const t = useT("chat");
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(plainAnswer(message.content));
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      showToast(t("answer.copyFailed"), "error");
    }
  };

  return (
    <>
      <div className="-ml-2 mt-1 flex flex-wrap items-center gap-x-0.5">
        <Tooltip content={<KeyActionTip name={t("answer.copy")} effect={t("help.copy")} />}>
          <Button variant="ghost" size="sm" onClick={() => void copy()}>
            {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            <span aria-live="polite">{copied ? t("answer.copied") : t("answer.copy")}</span>
          </Button>
        </Tooltip>
        {/* The picker draws its own button, so the tip sits on a wrapper (hover only). */}
        <Tooltip content={<KeyActionTip name={t("answer.askAnother")} effect={t("help.askAnother")} />} disabled={busy}>
          <span className="inline-flex">
            <ModelPicker
              value={current}
              label={t("answer.askAgain")}
              onPick={onRetryWith}
              onOpenSettings={onOpenSettings}
              disabled={busy}
              buttonClassName={buttonClasses("ghost", "sm")}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("answer.askAnother")}
              <PickerCaret />
            </ModelPicker>
          </span>
        </Tooltip>
        <Tooltip content={<KeyActionTip name={t("answer.saveToLibrary")} effect={t("help.saveToLibrary")} />}>
          <Button variant="ghost" size="sm" onClick={() => setSaving(true)} disabled={message.id < 0}>
            <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
            {t("answer.saveToLibrary")}
          </Button>
        </Tooltip>
        <Tooltip content={<KeyActionTip name={t("answer.addToInstructions")} effect={t("help.addToInstructions")} />}>
          <Button variant="ghost" size="sm" onClick={() => setAddOpen(true)} disabled={message.id < 0}>
            <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
            {t("answer.addToInstructions")}
          </Button>
        </Tooltip>
      </div>
      {saving && <SaveDialog messageId={message.id} initial={titleFrom(question)} answer={message.content} onClose={() => setSaving(false)} />}
      <AddToInstructions open={addOpen} workspaceId={workspaceId} messageId={message.id} text={plainAnswer(message.content)} onClose={() => setAddOpen(false)} />
    </>
  );
}

/**
 * The document that is stored is the text in the box, as it is: code, HTML, links and everything else
 * stay, and only hidden characters are removed. If some had to go, the box is cleaned and says how many,
 * and nothing is saved until it is read again. The backend refuses anything cleaning would change, so
 * what was shown is what is stored.
 */
function SaveDialog({ messageId, initial, answer, onClose }: { messageId: number; initial: string; answer: string; onClose: () => void }) {
  const t = useT("chat");
  const [title, setTitle] = useState(initial);
  const [text, setText] = useState(() => sanitizeDocumentText(answer));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const save = async () => {
    const name = title.trim();
    if (!name || !text.trim() || busy) return;
    const clean = sanitizeDocumentText(text);
    if (clean !== text) {
      const hidden = hiddenCount(text);
      setText(clean);
      const cap = formatNumber(DOCUMENT_CAP);
      setError(
        hidden > 0
          ? Array.from(text).length - hidden > DOCUMENT_CAP
            ? t("save.removedHiddenAndCut", { count: hidden, cap })
            : t("save.removedHidden", { count: hidden })
          : t("save.cutAt", { cap }),
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveAnswerToLibrary(messageId, name, text);
      showToast(t("save.saved"), "success");
      onClose();
    } catch (e) {
      setError(plainError(e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("save.title")}
      description={t("save.description")}
      size="lg"
      initialFocusRef={input}
      dismissible={!busy}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("dialog.cancel")}
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={busy || !title.trim() || !text.trim()}>
            {busy ? t("save.saving") : t("save.save")}
          </Button>
        </>
      }
    >
      <label className="ui-section mb-1.5 block text-foreground" htmlFor="ws-save-title">
        {t("save.documentName")}
      </label>
      <input
        id="ws-save-title"
        ref={input}
        value={title}
        maxLength={120}
        onChange={(e) => setTitle(e.target.value)}
        className="ui-body w-full rounded-lg border border-input bg-background px-3 py-2 text-foreground outline-none ui-focus ui-r-lg"
      />
      <label className="ui-section mb-1.5 mt-3 block text-foreground" htmlFor="ws-save-text">
        {t("save.textToSave")}
      </label>
      <textarea
        id="ws-save-text"
        value={text}
        rows={10}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        className="ui-body max-h-[45vh] w-full resize-y overflow-y-auto rounded-lg border border-input bg-background px-3 py-2 text-foreground outline-none ui-focus ui-r-lg"
      />
      <p className="ui-meta mt-1 text-right tabular-nums text-muted-foreground">
        {t("save.length", { length: formatNumber(text.length) })}
      </p>
      {error && (
        <p role="alert" className="ui-body mt-2 text-destructive">
          {error}
        </p>
      )}
    </Dialog>
  );
}

export { INSTRUCTION_CAP } from "./instructionText";

/** An answer as plain instruction text (see `instructionText.ts`): what the dialog starts from. */
export function plainInstructionText(markdown: string): string {
  return sanitizeInstructionText(markdown);
}

function AddToInstructions({ open, workspaceId, messageId, text, onClose }: { open: boolean; workspaceId: string; messageId: number; text: string; onClose: () => void }) {
  if (!open) return null;
  return <AddToInstructionsDialog workspaceId={workspaceId} messageId={messageId} preview={plainInstructionText(text)} onClose={onClose} />;
}

/**
 * The words the person reviews are the words that are stored: the box is editable, what is in it
 * is sent as it is, and the backend refuses anything that cleaning would change. If the text has
 * hidden characters, HTML or link targets (typed or pasted), the box is cleaned and nothing is
 * sent until it is reviewed again. Undo puts the instructions back right after.
 */
function AddToInstructionsDialog({ workspaceId, messageId, preview, onClose }: { workspaceId: string; messageId: number; preview: string; onClose: () => void }) {
  const t = useT("chat");
  const [text, setText] = useState(preview);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ before: string } | null>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const confirm = async () => {
    if (busy || !text.trim()) return;
    const clean = sanitizeInstructionText(text);
    if (clean !== text) {
      const removed = describeRemoved(text);
      setText(clean);
      setError(t("instructions.removed", { what: removed.length ? removed.join(t("list.separator")) : t("instructions.extraSpaces") }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const store = useWorkspaceStore.getState();
      const before = ((await store.loadDetail(workspaceId)) ?? store.details[workspaceId])?.instructions ?? "";
      await addAnswerToInstructions(messageId, text);
      void store.loadDetail(workspaceId);
      setDone({ before });
    } catch (e) {
      // The backend's own words, for example that something the answer used left this workspace.
      setError(plainError(e));
    } finally {
      setBusy(false);
    }
  };
  const undo = async () => {
    if (!done || busy) return;
    setBusy(true);
    setError(null);
    try {
      await useWorkspaceStore.getState().update(workspaceId, { instructions: done.before });
      showToast(t("instructions.undone"), "success");
      onClose();
    } catch (e) {
      setError(plainError(e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={done ? t("instructions.titleDone") : t("instructions.title")}
      description={t("instructions.description")}
      size="lg"
      initialFocusRef={field}
      dismissible={!busy}
      footer={
        done ? (
          <>
            <Button onClick={() => void undo()} disabled={busy}>
              {t("instructions.undo")}
            </Button>
            <Button variant="primary" onClick={onClose} disabled={busy}>
              {t("instructions.done")}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose} disabled={busy}>
              {t("dialog.cancel")}
            </Button>
            <Button variant="primary" onClick={() => void confirm()} disabled={busy || !text.trim()}>
              {busy ? t("instructions.adding") : t("answer.addToInstructions")}
            </Button>
          </>
        )
      }
    >
      <label htmlFor="ws-add-instr" className="ui-section mb-1.5 block text-foreground">
        {t("instructions.textToAdd")}
      </label>
      <textarea
        id="ws-add-instr"
        ref={field}
        value={text}
        readOnly={!!done}
        maxLength={INSTRUCTION_CAP}
        rows={10}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        className="ui-body max-h-[50vh] w-full resize-y overflow-y-auto rounded-lg border border-input bg-background px-3 py-2 text-foreground outline-none ui-focus ui-r-lg"
      />
      <p className="ui-meta mt-1 text-right tabular-nums text-muted-foreground">
        {t("instructions.length", { length: formatNumber(text.length), cap: formatNumber(INSTRUCTION_CAP) })}
      </p>
      {error && (
        <p role="alert" className="ui-body mt-2 text-destructive">
          {error}
        </p>
      )}
    </Dialog>
  );
}
