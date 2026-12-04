import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Undo2 } from "lucide-react";
import { EMPTY_ENTRY, useLiveNotesStore } from "../../stores/liveNotesStore";
import { NotePage } from "../../live-notes/NotePage";
import { docToMarkdown } from "../../live-notes/page";
import { copyText } from "../../live-notes/clipboard";
import { saveExportFile } from "../../lib/export";
import { codedField } from "../../lib/codedText";
import { aiSend, type PrivateSend } from "../../lib/privateSend";
import { useConfigStore } from "../../stores/configStore";
import { can, endedSentence, endedWords, inFlight, notCoveredText, runWords } from "../../live-notes/runState";
import { MovedOnlineLine } from "../../live-notes/MovedOnline";
import { undoText } from "../../live-notes/undoLabel";
import { useMeetingStore } from "../../stores/meetingStore";
import { useT } from "../../i18n";

interface NotesTabProps {
  meetingId: string;
  title: string;
  /** Jump to the transcript line spoken at this meeting time (ms). */
  onJump?: (ms: number) => void;
  /** The meeting is kept out of AI: Update and Keep going send its transcript to the notes model, so they ask first. */
  aiPrivate?: boolean;
  /** The container's ask-first window (it names where the text goes); runs `run` at once when the meeting is not private. */
  askFirst?: (run: () => void, send?: PrivateSend | null) => void;
}

/** The notes of a meeting, set as a page. Editable; copy or save as Markdown. */
export function NotesTab({ meetingId, title, onJump, aiPrivate = false, askFirst }: NotesTabProps) {
  const t = useT("meeting");
  const tn = useT("liveNotes");
  const store = useLiveNotesStore;
  const { doc, undoStack } = store((s) => s.entries[meetingId] ?? EMPTY_ENTRY);
  const settings = store((s) => s.settings);
  const run = store((s) => s.runs[meetingId] ?? null);
  const notice = store((s) => s.notice);
  const live = useMeetingStore((s) => s.activeMeeting?.id === meetingId);
  const error = store((s) => s.error);
  const [loaded, setLoaded] = useState(false);
  const llmProvider = useConfigStore((s) => s.llmProvider);
  // The notes model is the one chosen for notes, or the active AI when it is on automatic.
  const ask = (run: () => void) => (askFirst ? askFirst(run, aiSend(settings?.provider ?? llmProvider)) : run());

  useEffect(() => {
    let off: (() => void) | null = null;
    let gone = false;
    setLoaded(false);
    void store
      .getState()
      .attach(meetingId)
      .then((u) => {
        if (gone) u();
        else off = u;
        setLoaded(true);
      });
    return () => {
      gone = true;
      off?.();
    };
  }, [meetingId, store]);

  const actions = useMemo(() => {
    const s = store.getState();
    return {
      setText: (id: string, text: string) => void s.setText(meetingId, id, text),
      setType: (id: string, type: Parameters<typeof s.setType>[2]) => void s.setType(meetingId, id, type),
      togglePin: (id: string) => void s.togglePin(meetingId, id),
      addLine: (type: Parameters<typeof s.addLine>[1], parent: string | null, text: string, after?: string | null) => void s.addLine(meetingId, type, parent, text, after),
      deleteLine: (id: string) => void s.deleteLine(meetingId, id),
      undo: () => void s.undo(meetingId),
    };
  }, [store, meetingId]);

  const mine = doc;
  const markdown = docToMarkdown(mine, title);
  const empty = !mine || mine.blocks.length === 0;

  return (
    <div className="rs-root mx-auto w-full max-w-3xl" data-testid="notes-tab">
      <div className="rs-head">
        <h2 className="rs-status">{t("notes.title")}</h2>
        <button type="button" className="rs-tool rs-tool-solid" disabled={empty} onClick={() => void copyText(markdown, t("notes.copied"))}>
          <Copy className="h-3 w-3" aria-hidden />
          {t("notes.copyAsMarkdown")}
        </button>
        <button
          type="button"
          className="rs-tool rs-tool-solid"
          disabled={empty}
          onClick={() => void saveExportFile({ defaultName: t("notes.fileName", { title: title || t("notes.fileNameFallback") }), extension: "md", filterLabel: t("notes.markdownFilter"), content: markdown, aiPrivate })}
        >
          <Download className="h-3 w-3" aria-hidden />
          {t("notes.saveAsFile")}
        </button>
        {undoStack.length > 0 && (
          <button type="button" className="rs-tool" onClick={() => void store.getState().undo(meetingId)}>
            <Undo2 className="h-3 w-3" aria-hidden />
            {undoText(tn, undoStack[undoStack.length - 1].label)}
          </button>
        )}
      </div>
      <MovedOnlineLine moved={run?.moved_online} what="Notes" onDismiss={() => void store.getState().dismissMoved(meetingId)} />
      {run && !(empty && run.status === "off") && !(empty && run.ended?.kind === "nothing_to_note") && (
        <div className="rs-notice" role="group" aria-label={t("notes.state")}>
          <div className="rs-notice-title" data-testid="notes-tab-state">
            {live ? runWords("notes", run.status, run.status !== "off", { manual: settings?.update_mode === "manual" }).word : endedWords(run)}
          </div>
          {!live && endedSentence(run.ended) && <p>{endedSentence(run.ended)}</p>}
          {!live && notCoveredText(run.not_covered) && <p>{notCoveredText(run.not_covered)}</p>}
          {run.reason && !live && ["error", "capped", "paused"].includes(run.status) && <p>{codedField(run, "reason")}</p>}
          {!live && (can(run, "update") || can(run, "keep_going") || inFlight(run)) && (
            <div className="rs-notice-actions">
              {(can(run, "update") || inFlight(run)) && (
                <button type="button" className="rs-tool rs-tool-solid" disabled={inFlight(run)} onClick={() => ask(() => void store.getState().updateNow(meetingId, aiPrivate))}>
                  {inFlight(run) ? t("notes.updating") : t("notes.update")}
                </button>
              )}
              {can(run, "keep_going") && (
                <button type="button" className="rs-tool" onClick={() => ask(() => void store.getState().keepGoing(meetingId, aiPrivate))}>
                  {t("notes.keepGoing")}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {notice && (
        <div className="rs-notice" role="status">
          <div className="rs-notice-title">{t("notes.notUpdated")}</div>
          <p>{notice}</p>
        </div>
      )}
      {error && (
        <div className="rs-notice" role="alert">
          <div className="rs-notice-title">{t("notes.failed")}</div>
          <p>{error}</p>
        </div>
      )}
      {!loaded ? (
        <p className="rs-empty text-muted-foreground" role="status">{t("notes.loading")}</p>
      ) : empty && run?.ended?.kind === "nothing_to_note" ? (
        <div className="rs-empty">
          <h3>{t("notes.nothingTitle")}</h3>
          <p>{endedSentence(run.ended)}</p>
        </div>
      ) : empty ? (
        <div className="rs-empty">
          <h3>{t("notes.noneTitle")}</h3>
          <p>{t("notes.noneBody")}</p>
        </div>
      ) : (
        <NotePage
          doc={mine!}
          colors={settings?.colors ?? true}
          editable
          jump={onJump}
          actions={actions}
          className="min-h-[24rem]"
        />
      )}
    </div>
  );
}
