import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Loader2 } from "lucide-react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Button, Dialog, Tooltip } from "../../ui";
import { applyRecognizeReview, getRecognizeReview, getRecordingInfo, listPeople, undoRecognizePeople } from "../../lib/ipc";
import { messageOf } from "../../lib/plainError";
import { BackendError } from "../../lib/backendMessage";
import {
  buildDecisions,
  initialRows,
  isUnanswered,
  reviewCounts,
  speakersByTalk,
  type RowState,
  type RowStates,
} from "../../lib/recognizeReview";
import type { PersonInfo, RecognizeReview } from "../../lib/types";
import { useAudioPlayerStore } from "../../stores/audioPlayerStore";
import { useRecognizeStore } from "../../stores/recognizeStore";
import { useToastStore } from "../../stores/toastStore";
import { cn } from "../../lib/utils";
import i18n, { useT } from "../../i18n";
import { ReviewRow, personOptions } from "./ReviewRow";

interface Props {
  meetingId: string;
}

/**
 * Plays a speaker's sample (a few seconds of the recording) from its own audio element, so the meeting's player is
 * left alone (it is paused while a sample plays). One sample plays at a time; it stops at its end, or when the
 * dialog closes. `canPlay` is false when the meeting has no recording to play.
 */
function useClipPlayer(meetingId: string) {
  const [src, setSrc] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    getRecordingInfo(meetingId)
      .then((info) => {
        if (!cancelled) setSrc(info ? convertFileSrc(info.path) : null);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
      audio.current?.pause();
      audio.current = null;
    };
  }, [meetingId]);

  const stop = useCallback(() => {
    audio.current?.pause();
    setPlaying(null);
  }, []);

  const toggle = useCallback(
    (id: string, clip: { start_ms: number; end_ms: number }) => {
      if (!src) return;
      if (playing === id) {
        stop();
        return;
      }
      audio.current?.pause();
      useAudioPlayerStore.getState().pause();
      const el = audio.current ?? new Audio();
      audio.current = el;
      el.onended = () => setPlaying(null);
      el.onerror = () => setPlaying(null);
      el.ontimeupdate = () => {
        if (el.currentTime * 1000 >= clip.end_ms) {
          el.pause();
          setPlaying((now) => (now === id ? null : now));
        }
      };
      el.src = src;
      el.currentTime = clip.start_ms / 1000;
      setPlaying(id);
      el.play().catch(() => setPlaying((now) => (now === id ? null : now)));
    },
    [src, playing, stop],
  );

  return { canPlay: src !== null, playing, toggle, stop };
}

/**
 * "Who spoke in this meeting?": the review after a "Recognize people" run. One row per speaker, most talk first,
 * each with a sample of its voice and what NexQ proposes. Nothing changes until "Save names"; rows that are
 * unchecked, unchanged or only shown for information change nothing. Saving ends with one toast that can take it back.
 */
export function RecognizeReviewDialog({ meetingId }: Props) {
  const t = useT("meeting");
  const closeReview = useRecognizeStore((s) => s.closeReview);
  const [review, setReview] = useState<RecognizeReview | null>(null);
  const [people, setPeople] = useState<PersonInfo[]>([]);
  const [rows, setRows] = useState<RowStates>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmedOpen, setConfirmedOpen] = useState(false);
  const saveRef = useRef<HTMLButtonElement | null>(null);
  const clips = useClipPlayer(meetingId);

  const load = useCallback(() => {
    setError(null);
    setReview(null);
    Promise.all([getRecognizeReview(meetingId), listPeople().catch(() => [] as PersonInfo[])])
      .then(([r, p]) => {
        const list = Array.isArray(p) ? p : [];
        setReview(r);
        setPeople(list);
        setRows(initialRows(r, list));
      })
      .catch((e) => setError(messageOf(e)));
  }, [meetingId]);
  useEffect(load, [load]);

  // Keyboard: once the proposals are there, Enter saves them as they are (and Escape skips).
  useEffect(() => {
    if (review) saveRef.current?.focus({ preventScroll: true });
  }, [review]);

  const close = useCallback(() => {
    clips.stop();
    closeReview(meetingId);
  }, [clips, closeReview, meetingId]);

  const speakers = useMemo(() => (review ? speakersByTalk(review) : []), [review]);
  const options = useMemo(
    () => (review ? personOptions(people, review, t("recognize.review.newPerson")) : []),
    [people, review, t],
  );
  const decisions = useMemo(() => (review ? buildDecisions(review, rows, people) : []), [review, rows, people]);
  const waiting = useMemo(() => speakers.some((s) => isUnanswered(s, rows[s.speaker_id] ?? ({} as RowState), people)), [speakers, rows, people]);
  const counts = review ? reviewCounts(review) : null;

  const change = useCallback((id: string, patch: Partial<RowState>) => {
    setRows((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }, []);

  const save = async () => {
    if (!review || saving || decisions.length === 0 || waiting) return;
    clips.stop();
    setSaving(true);
    try {
      const done = await applyRecognizeReview(meetingId, decisions);
      const store = useRecognizeStore.getState();
      store.clearReady(meetingId);
      store.closeReview(meetingId);
      store.notifyChanged(meetingId);
      // Keyed by meeting: a second save replaces the first toast, so the newest save's Undo is always the one offered
      // (the same message twice would otherwise be dropped as a duplicate).
      useToastStore.getState().setKeyedToast(savedToastKey(meetingId), String(t("recognize.review.saved")), "success", {
        label: String(t("recognize.review.undo")),
        onClick: () => void undo(meetingId, done.undo_id),
      });
    } catch (e) {
      useToastStore.getState().setKeyedToast(savedToastKey(meetingId), String(t("recognize.review.saveFailed", { reason: messageOf(e) })), "error");
      setSaving(false);
    }
  };

  const confirmed = speakers.filter((s) => s.status === "confirmed");
  const main = speakers.filter((s) => s.status !== "confirmed");
  const saveReason = decisions.length === 0 ? t("recognize.review.nothingToSave") : waiting ? t("recognize.review.answerFirst") : null;
  const description = review
    ? review.speakers.length === 0
      ? t("recognize.review.empty")
      : t("recognize.review.description", { count: review.speakers.length })
    : undefined;

  const renderRow = (s: (typeof speakers)[number]) => (
    <ReviewRow
      key={s.speaker_id}
      speaker={s}
      review={review!}
      row={rows[s.speaker_id] ?? { include: false, pick: "", name: s.label, same: null, mergeInto: null }}
      people={people}
      options={options}
      playing={clips.playing === s.speaker_id}
      canPlay={clips.canPlay}
      onPlay={() => s.clip && clips.toggle(s.speaker_id, s.clip)}
      onChange={(patch) => change(s.speaker_id, patch)}
    />
  );

  return (
    <Dialog
      open
      size="xl"
      title={t("recognize.review.title")}
      description={description}
      onClose={close}
      dismissible={!saving}
      footer={
        <>
          {counts && (
            <span className="ui-meta mr-auto text-muted-foreground" data-testid="review-footer-count">
              {t("recognize.review.selected", { count: decisions.length })}
            </span>
          )}
          <Button onClick={close} disabled={saving}>
            {t("recognize.review.skip")}
          </Button>
          <Tooltip content={saveReason ?? ""} disabled={!saveReason}>
            <Button
              ref={saveRef}
              variant="primary"
              aria-disabled={!!saveReason || saving || !review || undefined}
              className={cn((saveReason || !review) && "opacity-60")}
              onClick={() => void save()}
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              {t("recognize.review.save")}
            </Button>
          </Tooltip>
        </>
      }
    >
      {error ? (
        <div role="alert" className="flex flex-col items-start gap-2 py-4" data-testid="review-error">
          <p className="ui-body text-foreground">{t("recognize.review.loadFailed")}</p>
          <p className="ui-meta text-muted-foreground">{error}</p>
          <Button onClick={load}>{t("recognize.retry")}</Button>
        </div>
      ) : !review ? (
        <p role="status" className="ui-body flex items-center gap-2 py-6 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {t("recognize.review.loading")}
        </p>
      ) : (
        <div data-testid="recognize-review">
          {counts && counts.speakers > 0 && (
            <p className="ui-meta mb-2 text-muted-foreground" data-testid="review-counts">
              {t("recognize.review.counts", counts)}
            </p>
          )}
          {main.length > 0 && (
            <>
              <div className="ui-meta sticky -top-3 z-10 hidden grid-cols-[1rem_1.75rem_minmax(0,13rem)_minmax(0,1fr)] gap-x-3 border-b border-border bg-popover px-2 pb-1.5 pt-4 font-medium text-muted-foreground sm:grid" aria-hidden="true">
                <span />
                <span />
                <span>{t("recognize.review.colSpeaker")}</span>
                <span>{t("recognize.review.colWho")}</span>
              </div>
              <ul className="divide-y divide-border/50">{main.map(renderRow)}</ul>
            </>
          )}
          {confirmed.length > 0 && (
            <div className="mt-3">
              <button
                type="button"
                aria-expanded={confirmedOpen}
                onClick={() => setConfirmedOpen((v) => !v)}
                className="ui-body ui-focus flex items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground outline-none hover:text-foreground"
              >
                <ChevronRight className={cn("h-3.5 w-3.5 transition-transform duration-150 motion-reduce:transition-none", confirmedOpen && "rotate-90")} aria-hidden="true" />
                {t("recognize.review.confirmed", { count: confirmed.length })}
              </button>
              {confirmedOpen && <ul className="mt-1 divide-y divide-border/50">{confirmed.map(renderRow)}</ul>}
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

/** Takes back what saving the review did, and says so (the people and voices it added are removed). */
async function undo(meetingId: string, undoId: string): Promise<void> {
  const store = useRecognizeStore.getState();
  try {
    const removed = await undoRecognizePeople(meetingId, undoId);
    store.notifyChanged(meetingId);
    // The review can be read again from "Review results".
    if (removed) store.markReady(meetingId);
    toast(meetingId, String(i18n.t(removed ? "app:jobs.recognizedUndone" : "app:jobs.recognizedNothingToUndo")), "info");
  } catch (e) {
    // The backend refuses an undo that is no longer valid (a newer save, or the meeting changed since): its own
    // sentence, in the window's language, says why. Any other failure gets the general one.
    const why = e instanceof BackendError && e.message ? e.message : String(i18n.t("app:jobs.recognizedUndoFailed"));
    toast(meetingId, why, "error");
  }
}

const savedToastKey = (meetingId: string) => `recognize-saved:${meetingId}`;

/** The toast of the last save or undo of a meeting: it replaces the one before, even when the words are the same. */
function toast(meetingId: string, message: string, type: "success" | "info" | "error"): void {
  useToastStore.getState().setKeyedToast(savedToastKey(meetingId), message, type);
}

