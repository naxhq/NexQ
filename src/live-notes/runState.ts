// What a helper's run state means for the panel: the words, which buttons exist,
// and the plain facts the header shows. Pure, so both panels and the tests share it.
import type { NotCovered, NotetakerState, RunAction, RunEnded } from "../lib/types";
import i18n from "../i18n";
import { codedField } from "../lib/codedText";
import { formatClock } from "./page";

export type RunKind = "notes" | "brief";
export type RunStatusName = NotetakerState["status"];

export interface RunLike {
  status?: RunStatusName;
  can?: RunAction[];
}

/** What the backend says may be done now. No state yet means nothing yet. */
export function can(run: RunLike | null | undefined, action: RunAction): boolean {
  return !!run?.can?.includes(action);
}

/** A model call is going: the only time a button is disabled for the run's sake. */
export const inFlight = (run: RunLike | null | undefined): boolean => run?.status === "running";

/** One set of words for what a helper is doing. */
export function runWords(kind: RunKind, status: RunStatusName | undefined, enabled: boolean, opts: { manual?: boolean } = {}): { word: string; note?: string } {
  const t = (key: string) => i18n.t(`liveNotes:run.${key}`);
  if (!enabled) return { word: i18n.t("common:off") };
  switch (status) {
    case "running":
      return { word: kind === "notes" ? t("takingNotes") : t("checking") };
    case "paused":
    case "capped":
      return { word: t("paused") };
    case "error":
    case "finished":
    case "off":
      return { word: t("stopped") };
    case "on":
      return opts.manual ? { word: t("waitingForYou"), note: t("pressUpdateNow") } : { word: t("on") };
    default:
      return opts.manual ? { word: t("waitingForYou"), note: t("pressUpdateNow") } : { word: t("waitingForSpeech") };
  }
}

/** "next update in 12 s", from a deadline; one string per second. */
export function countdownText(deadline: number, now: number): string {
  const s = Math.max(0, Math.ceil((deadline - now) / 1000));
  if (s === 0) return i18n.t("liveNotes:countdown.soon");
  return s < 90 ? i18n.t("liveNotes:countdown.seconds", { n: s }) : i18n.t("liveNotes:countdown.minutes", { n: Math.ceil(s / 60) });
}

/** "Not covered: 2:00 to 40:00", from the backend's range. */
export function notCoveredText(nc: NotCovered | null | undefined): string | null {
  return nc ? i18n.t("liveNotes:notCovered", { from: formatClock(nc.from_ms), to: formatClock(nc.to_ms) }) : null;
}

/** One plain sentence for why the notes of a finished meeting ended as they did. */
export function endedSentence(ended: RunEnded | null | undefined): string | null {
  if (!ended) return null;
  const base = i18n.t(`liveNotes:ended.sentence.${ended.kind}`);
  // The backend's detail is only what the sentence cannot say (an error text, how to go on).
  const detail = codedField(ended, "detail").trim();
  return detail ? `${base} ${/[.!?]$/.test(detail) ? detail : `${detail}.`}` : base;
}

/** What became of the notes of a meeting that is over, in plain words. */
export function endedWords(run: { status?: RunStatusName; not_covered?: NotCovered | null; ended?: RunEnded | null } | null | undefined): string {
  if (run?.ended) return i18n.t(`liveNotes:ended.heading.${run.ended.kind}`);
  switch (run?.status) {
    case "capped":
      return i18n.t("liveNotes:ended.heading.limit");
    case "error":
      return i18n.t("liveNotes:ended.heading.error");
    case "paused":
      return i18n.t("liveNotes:ended.pausedAtEnd");
    case "running":
    case "on":
    case "waiting":
      // Between passes the notes are still being worked on: a live word, never "Finished".
      return runWords("notes", run.status, true).word;
    default:
      return run?.not_covered ? i18n.t("liveNotes:ended.heading.out_of_time") : i18n.t("liveNotes:ended.heading.covered");
  }
}

/** The model a run will use, said before it is turned on. */
export function modelLine(chosen: { provider: string | null; label: string }, automatic: { label: string } | null): string {
  if (chosen.provider) return i18n.t("liveNotes:modelLine.uses", { label: chosen.label });
  return automatic ? i18n.t("liveNotes:modelLine.automaticUses", { label: automatic.label }) : i18n.t("liveNotes:modelLine.automaticChoosing");
}
