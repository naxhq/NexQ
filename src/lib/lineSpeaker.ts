// Giving one transcript line (or bubble of lines) to another person, by hand, while a meeting runs.
//
// Who a line belongs to is the pair `speaker_id` + `speaker_tag` (see speakerLabels.ts):
//  - online call: speaker_id "them" and the person's tag ("S2"), the person is `them:S2`;
//  - in person: the diarized person's speaker_id ("speaker_1") and its tag ("S2").
// A correction is kept in the transcript store by segment id (it survives the line growing) and is saved
// like any other speaker, so nothing here adds a field the backend does not know.
//
// A person made for a single line gets a tag the detectors never hand out: "X1", "X2"... Detectors give
// "S<n>" (the Rust side reads a tag only as `S` + digits, or `speaker_<n>`; anything else is harmless
// and shown by the name saved for the person). Online the person is `them:X1`; in person `manual_X1`.

import type { SpeakerIdentity, TranscriptSegment, LineSpeakerChangedEvent } from "./types";
import { useSpeakerStore } from "../stores/speakerStore";
import { useTranscriptStore, type LineSpeaker } from "../stores/transcriptStore";
import { emitLineSpeakerChanged } from "./events";
import { setLinesByHand } from "./ipc";
import { countedWords } from "./countedWords";
import { REMOTE_SPEAKER_COLORS, SPEAKER_COLORS } from "./speakerColors";
import { remoteKeyOf, remoteSpeakerId } from "./speakerLabels";

/** Tells this window from the other one, so a window ignores its own echo of the event. */
const WINDOW_INSTANCE = Math.random().toString(36).slice(2) + Date.now().toString(36);

export type LineKind = "remote" | "person";

/** The people the lines of a kind can go to. */
export interface LinePerson {
  key: string;
  /** The name as saved (English default or as typed): show it with speakerDisplayName. */
  name: string;
  color: string;
  to: LineSpeaker;
}

export type ManualPerson = NonNullable<LineSpeakerChangedEvent["person"]>;

const MANUAL_TAG = /^X(\d+)$/;
const MANUAL_REMOTE_KEY = /^them:X\d+$/;
const MANUAL_PERSON_KEY = /^manual_X\d+$/;

/** Whether `key` is a person made by hand for single lines. */
export function isManualPersonKey(key: string): boolean {
  return MANUAL_REMOTE_KEY.test(key) || MANUAL_PERSON_KEY.test(key);
}

/**
 * What kind of line this is for changing its speaker: a line from the other side of an online call
 * ("remote", tagged or not), or one of a diarized person in a room ("person"). Lines of "you", of the
 * "room", and those still waiting for their speaker ("__pending") cannot be changed: null.
 */
export function lineKindOf(segment: Pick<TranscriptSegment, "speaker" | "speaker_id">): LineKind | null {
  if (segment.speaker === "User") return null;
  const id = segment.speaker_id ?? "them";
  if (id === "you" || id === "room" || id === "__pending") return null;
  return id === "them" ? "remote" : "person";
}

/** The person a line belongs to now (`them:S2`, `speaker_1`), or null for an untagged line of the other side. */
export function personKeyOfLine(segment: TranscriptSegment): string | null {
  const kind = lineKindOf(segment);
  if (kind === "remote") return remoteKeyOf({ ...segment, speaker_id: segment.speaker_id ?? "them" });
  return kind === "person" ? (segment.speaker_id ?? null) : null;
}

/** The tag a person's lines carry: from a line already seen, else from the id ("speaker_1" is "S2"). */
function tagOfPerson(key: string, segments: TranscriptSegment[]): string | undefined {
  const seen = segments.find((s) => s.speaker_id === key && s.speaker_tag);
  if (seen) return seen.speaker_tag;
  if (MANUAL_PERSON_KEY.test(key)) return key.slice("manual_".length);
  const n = /^speaker_(\d+)$/.exec(key);
  return n ? `S${Number(n[1]) + 1}` : undefined;
}

function colorFor(kind: LineKind, speakers: Record<string, SpeakerIdentity>): string {
  const palette = kind === "remote" ? REMOTE_SPEAKER_COLORS : SPEAKER_COLORS;
  const used = new Set(Object.values(speakers).map((s) => (s.color ?? "").toLowerCase()));
  return palette.find((c) => !used.has(c)) ?? palette[Object.keys(speakers).length % palette.length];
}

/** The other people of this meeting that lines of `kind` can go to (a remote voice, or a diarized person). */
export function peopleForKind(
  kind: LineKind,
  speakers: Record<string, SpeakerIdentity>,
  segments: TranscriptSegment[],
): LinePerson[] {
  const people: LinePerson[] = [];
  for (const s of Object.values(speakers)) {
    if (kind === "remote") {
      if (s.source !== "remote_tag" || !s.id.startsWith("them:")) continue;
      people.push({ key: s.id, name: s.display_name, color: s.color ?? REMOTE_SPEAKER_COLORS[0], to: { speaker_id: "them", speaker_tag: s.id.slice("them:".length) } });
    } else {
      if (s.source !== "diarization") continue;
      const tag = tagOfPerson(s.id, segments);
      people.push({ key: s.id, name: s.display_name, color: s.color ?? SPEAKER_COLORS[0], to: tag ? { speaker_id: s.id, speaker_tag: tag } : { speaker_id: s.id } });
    }
  }
  return people;
}

/** The number for the next person made by hand: above every X-tag in use. */
function nextManualNumber(speakers: Record<string, SpeakerIdentity>, segments: TranscriptSegment[]): number {
  let highest = 0;
  for (const key of Object.keys(speakers)) {
    const n = /X(\d+)$/.exec(key);
    if (n && isManualPersonKey(key)) highest = Math.max(highest, Number(n[1]));
  }
  for (const s of segments) {
    const n = s.speaker_tag ? MANUAL_TAG.exec(s.speaker_tag) : null;
    if (n) highest = Math.max(highest, Number(n[1]));
  }
  return highest + 1;
}

/** A new person for single lines of `kind`: its id, tag and a colour no other person has. Nothing is stored yet. */
export function newManualPerson(
  kind: LineKind,
  name: string,
  speakers: Record<string, SpeakerIdentity> = useSpeakerStore.getState().speakers,
  segments: TranscriptSegment[] = useTranscriptStore.getState().segments,
): { person: ManualPerson; to: LineSpeaker } {
  const tag = `X${nextManualNumber(speakers, segments)}`;
  const color = colorFor(kind, speakers);
  if (kind === "remote") {
    return { person: { id: remoteSpeakerId(tag), name, color, source: "remote_tag" }, to: { speaker_id: "them", speaker_tag: tag } };
  }
  const id = `manual_${tag}`;
  return { person: { id, name, color, source: "diarization" }, to: { speaker_id: id, speaker_tag: tag } };
}

/**
 * Who a name typed for a line means: the person already called that (case and edge spaces ignored,
 * compared with the names as shown), else nobody (a new person is made).
 */
export function findPersonByName(
  typed: string,
  people: LinePerson[],
  shownName: (person: LinePerson) => string,
): LinePerson | null {
  const wanted = typed.trim().toLowerCase();
  if (!wanted) return null;
  return people.find((p) => shownName(p).trim().toLowerCase() === wanted) ?? null;
}

/** The segment ids of a line's own overrides, for Undo to offer. */
export function movedIds(ids: string[]): string[] {
  const overrides = useTranscriptStore.getState().speakerOverrides;
  return ids.filter((id) => overrides[id]);
}

/** Moves the words and lines counted for these lines from one in-person speaker to the other (online all remote talk counts for "them"). */
function moveCounted(ids: string[], pairs: (id: string) => [string, string] | null): void {
  const store = useSpeakerStore.getState();
  for (const id of ids) {
    const pair = pairs(id);
    const words = countedWords.get(id);
    if (!pair || words === undefined) continue;
    store.moveStats(pair[0], pair[1], words, 1);
  }
}

function notify(event: Omit<LineSpeakerChangedEvent, "origin">): void {
  emitLineSpeakerChanged({ origin: WINDOW_INSTANCE, ...event }).catch(() => {});
}

/**
 * Tells the backend which of these lines are set by hand and which are not (any more), so its after-meeting
 * voice pass leaves the first alone. Only the window where the user acted calls this. Fire and forget.
 */
function tellBackend(ids: string[], byHand: boolean): void {
  if (ids.length === 0) return;
  setLinesByHand(ids, byHand).catch(() => {});
}

/**
 * Give these lines, and only these, to `to`. `person` is a person made for them (stored first, and sent to
 * the other window). Only this window's stats move; the other window gets the lines.
 */
export function giveLinesToPerson(ids: string[], to: LineSpeaker, person?: ManualPerson): void {
  if (person) useSpeakerStore.getState().addManualPerson(person);
  const transcript = useTranscriptStore.getState();
  const current = (id: string) => transcript.segments.find((s) => s.id === id)?.speaker_id;
  moveCounted(ids, (id) => {
    const from = current(id);
    return from && from !== "them" && from !== "__pending" && to.speaker_id !== "them" ? [from, to.speaker_id] : null;
  });
  transcript.setLineSpeaker(ids, to);
  // A line given back the person it was detected as is no longer by hand.
  const overrides = useTranscriptStore.getState().speakerOverrides;
  tellBackend(ids.filter((id) => overrides[id]), true);
  tellBackend(ids.filter((id) => !overrides[id]), false);
  notify({ ids, to, person });
}

/** Put the detected speaker back on these lines (those not moved by hand are left alone). */
export function undoLinesSpeaker(ids: string[]): void {
  const transcript = useTranscriptStore.getState();
  const moved = movedIds(ids);
  if (moved.length === 0) return;
  const overrides = transcript.speakerOverrides;
  moveCounted(moved, (id) => {
    const from = overrides[id].to.speaker_id;
    const back = overrides[id].detected.speaker_id;
    return from !== "them" && back !== "them" && back !== "__pending" ? [from, back] : null;
  });
  transcript.undoLineSpeaker(moved);
  tellBackend(moved, false);
  notify({ ids: moved, to: null });
}

/** The other window's change to lines: held here the same way (no stats move here, no echo back). */
export function applyLineSpeakerEvent(event: LineSpeakerChangedEvent): void {
  if (event.origin === WINDOW_INSTANCE) return;
  if (event.person) useSpeakerStore.getState().addManualPerson(event.person);
  const transcript = useTranscriptStore.getState();
  if (event.to) transcript.setLineSpeaker(event.ids, event.to);
  else transcript.undoLineSpeaker(event.ids);
}

/** Whether a person made by hand still has a line (one nobody was left with is not saved with the meeting). */
export function manualPersonInUse(key: string, segments: TranscriptSegment[]): boolean {
  if (MANUAL_REMOTE_KEY.test(key)) {
    const tag = key.slice("them:".length);
    return segments.some((s) => s.speaker_tag === tag && (s.speaker_id ?? "them") === "them");
  }
  return segments.some((s) => s.speaker_id === key);
}

/** The speakers to save with a meeting: all of them, except a person made by hand that no line has. */
export function speakersToSave<T extends { id: string }>(speakers: T[], segments: TranscriptSegment[]): T[] {
  return speakers.filter((s) => !isManualPersonKey(s.id) || manualPersonInUse(s.id, segments));
}
