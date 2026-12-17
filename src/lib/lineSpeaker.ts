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
import { joinChain, joinKey, lineSpeakerOf, useTranscriptStore, type LineSpeaker } from "../stores/transcriptStore";
import { emitLineSpeakerChanged } from "./events";
import { setLinesByHand, setSpeakerJoined } from "./ipc";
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
    // A person all of whose lines went to someone else is not a choice any more (Undo brings it back).
    if (s.joined_into) continue;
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

/** The speaker-store key of a line's speaker: `them:S2` for a tagged line of the other side, else its speaker id. */
export function speakerKeyOfLine(speaker: LineSpeaker): string {
  return speaker.speaker_id === "them" && speaker.speaker_tag ? remoteSpeakerId(speaker.speaker_tag) : speaker.speaker_id;
}

/** Who a person's lines are detected as, from a key (`them:S2`, `speaker_1`): what a join of that person is keyed by. */
function lineSpeakerOfKey(key: string, segments: TranscriptSegment[]): LineSpeaker {
  if (key.startsWith("them:")) return { speaker_id: "them", speaker_tag: key.slice("them:".length) };
  // A line of the person as the pipeline said it (no correction, no join) tells the tag it really carries.
  const { speakerOverrides, joinedDetected } = useTranscriptStore.getState();
  const own = segments.find((s) => s.speaker_id === key && !speakerOverrides[s.id] && !joinedDetected[s.id]);
  if (own) return lineSpeakerOf(own);
  const tag = tagOfPerson(key, segments);
  return tag ? { speaker_id: key, speaker_tag: tag } : { speaker_id: key };
}

/** Who every stored line is shown as, by id: taken before and after a change to see which lines moved. */
function shownSpeakers(): Map<string, LineSpeaker> {
  return new Map(useTranscriptStore.getState().segments.map((s) => [s.id, lineSpeakerOf(s)]));
}

/** The ids of the lines whose shown speaker is not what `before` says. */
function movedSince(before: Map<string, LineSpeaker>): string[] {
  const moved: string[] = [];
  for (const s of useTranscriptStore.getState().segments) {
    const was = before.get(s.id);
    if (!was) continue;
    const now = lineSpeakerOf(s);
    if (was.speaker_id !== now.speaker_id || (was.speaker_tag ?? "") !== (now.speaker_tag ?? "")) moved.push(s.id);
  }
  return moved;
}

/**
 * Moves the words and lines counted for lines that changed person, from the person each had to the one each
 * has now (online all remote talk counts for "them", so nothing moves). Each window counts by itself.
 */
function moveCountedSince(before: Map<string, LineSpeaker>, moved: string[]): void {
  const now = new Map(useTranscriptStore.getState().segments.map((s) => [s.id, s.speaker_id]));
  const store = useSpeakerStore.getState();
  for (const id of moved) {
    const from = before.get(id)?.speaker_id;
    const to = now.get(id);
    const words = countedWords.get(id);
    if (!from || !to || words === undefined) continue;
    if (from === "them" || to === "them" || from === "__pending" || to === "__pending") continue;
    store.moveStats(from, to, words, 1);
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

/** A line is by hand when it has a correction of its own, or a join moved it (the join is the user's choice too). */
function byHandNow(id: string): boolean {
  const { speakerOverrides, joinedDetected } = useTranscriptStore.getState();
  return !!speakerOverrides[id] || !!joinedDetected[id];
}

/**
 * Speakers that came back to being shown (a line has them, and no join holds them any more) lose their
 * "joined away" mark. Without it a line put back on one by Undo would sit under a speaker no list shows.
 */
function revealJoinedInUse(): void {
  const store = useSpeakerStore.getState();
  const hidden = Object.values(store.speakers).filter((s) => s.joined_into);
  if (hidden.length === 0) return;
  const { segments, speakerJoins } = useTranscriptStore.getState();
  const held = new Set(Object.values(speakerJoins).map((j) => speakerKeyOfLine(j.from)));
  for (const s of hidden) {
    if (held.has(s.id)) continue;
    if (segments.some((line) => speakerKeyOfLine(lineSpeakerOf(line)) === s.id)) store.setJoined(s.id, null);
  }
}

/**
 * A speaker arrives on a line (or is seen again): it carries the "joined away" mark while a join holds it, and
 * not otherwise (the numbering restarted after a join was frozen: it is a new person, so it shows again).
 */
export function syncJoinMark(key: string): void {
  const store = useSpeakerStore.getState();
  const speaker = store.speakers[key];
  if (!speaker) return;
  const join = Object.values(useTranscriptStore.getState().speakerJoins).find((j) => speakerKeyOfLine(j.from) === key);
  if (join) {
    const into = speakerKeyOfLine(join.to);
    if (speaker.joined_into !== into) store.setJoined(key, into);
  } else if (speaker.joined_into) {
    store.setJoined(key, null);
  }
}

/**
 * Give these lines, and only these, to `to`. `person` is a person made for them (stored first, and sent to
 * the other window). Only this window's stats move; the other window gets the lines.
 */
export function giveLinesToPerson(ids: string[], to: LineSpeaker, person?: ManualPerson): void {
  if (person) useSpeakerStore.getState().addManualPerson(person);
  const before = shownSpeakers();
  useTranscriptStore.getState().setLineSpeaker(ids, to);
  moveCountedSince(before, movedSince(before));
  // A line given back the person it was detected as is no longer by hand (unless a join still moves it).
  tellBackend(ids.filter(byHandNow), true);
  tellBackend(ids.filter((id) => !byHandNow(id)), false);
  revealJoinedInUse();
  notify({ ids, to, person });
}

/** Put the detected speaker back on these lines (those not moved by hand are left alone). */
export function undoLinesSpeaker(ids: string[]): void {
  const transcript = useTranscriptStore.getState();
  const moved = movedIds(ids);
  if (moved.length === 0) return;
  const before = shownSpeakers();
  transcript.undoLineSpeaker(moved);
  moveCountedSince(before, movedSince(before));
  tellBackend(moved.filter(byHandNow), true);
  tellBackend(moved.filter((id) => !byHandNow(id)), false);
  revealJoinedInUse();
  notify({ ids: moved, to: null });
}

/** The join that holds `fromKey` (its person's lines go to another person), if any. */
function joinOfKey(fromKey: string): { from: LineSpeaker; to: LineSpeaker } | null {
  return Object.values(useTranscriptStore.getState().speakerJoins).find((j) => speakerKeyOfLine(j.from) === fromKey) ?? null;
}

/** The keys (of `joinKey`) of the joins made in this window: only this window tells the backend about the later lines. */
const joinsMadeHere = new Set<string>();
/** The later lines the backend was told are by hand because of a join, so a growing line is told once. */
const toldJoinedLines = new Set<string>();

/**
 * All lines of the person `fromKey`, and what they say later, go to `into` ("Actually this is Alice").
 * The person joined away is hidden (not deleted) so Undo can bring it back. Stats move to the other person.
 */
export function joinPerson(fromKey: string, into: LinePerson): void {
  if (fromKey === into.key) return;
  const transcript = useTranscriptStore.getState();
  const from = lineSpeakerOfKey(fromKey, transcript.segments);
  const before = shownSpeakers();
  transcript.joinSpeaker(from, into.to);
  if (!(joinKey(from) in useTranscriptStore.getState().speakerJoins)) return; // refused: it would go round in a circle
  const moved = movedSince(before);
  moveCountedSince(before, moved);
  useSpeakerStore.getState().setJoined(fromKey, into.key);
  joinsMadeHere.add(joinKey(from));
  tellBackend(moved, true);
  if (from.speaker_tag && into.to.speaker_tag) setSpeakerJoined(from.speaker_tag, into.to.speaker_tag).catch(() => {});
  notify({ ids: [], to: null, join: { from, to: into.to } });
}

/** Take back the join of `fromKey`: its person shows again and its lines come back to it. */
export function undoJoinPerson(fromKey: string): void {
  const join = joinOfKey(fromKey);
  if (!join) return;
  const transcript = useTranscriptStore.getState();
  const before = shownSpeakers();
  transcript.undoJoin(join.from);
  const moved = movedSince(before);
  moveCountedSince(before, moved);
  useSpeakerStore.getState().setJoined(fromKey, null);
  joinsMadeHere.delete(joinKey(join.from));
  for (const id of moved) toldJoinedLines.delete(id);
  // Lines with a correction of their own, or still moved by an earlier join of a chain, stay by hand.
  tellBackend(moved.filter((id) => !byHandNow(id)), false);
  if (join.from.speaker_tag) setSpeakerJoined(join.from.speaker_tag, null).catch(() => {});
  notify({ ids: [], to: null, join: { from: join.from, to: join.to, undone: true } });
}

/**
 * A final line that arrived later and was moved by a join made in this window: the backend is told it is by
 * hand, like the lines the join moved at once. Fire and forget, once per line.
 */
export function tellJoinedFinal(id: string): void {
  const { speakerOverrides, joinedDetected, speakerJoins } = useTranscriptStore.getState();
  if (Object.keys(speakerJoins).length === 0) {
    // No join is held any more (a new meeting, a cleared transcript): none was made here either.
    joinsMadeHere.clear();
    toldJoinedLines.clear();
    return;
  }
  const detected = joinedDetected[id];
  if (!detected || speakerOverrides[id] || toldJoinedLines.has(id)) return;
  // The first join of the chain is the one this window made, or a later link of it.
  if (!joinChain(detected, speakerJoins).some((j) => joinsMadeHere.has(joinKey(j.from)))) return;
  toldJoinedLines.add(id);
  tellBackend([id], true);
}

/** Joins stop catching new lines here (a chain of them, kept as the lines show it); nothing is told to anyone. */
function freezeJoinsHere(): void {
  joinsMadeHere.clear();
  const transcript = useTranscriptStore.getState();
  if (Object.keys(transcript.speakerJoins).length === 0) return;
  transcript.freezeJoins();
}

/**
 * The engine behind the other side changed how voices are told apart, so its speaker numbers start again:
 * a join must not catch the new "Speaker 2". Lines already joined keep who they show (they become corrections
 * of their own), the joins are cleared, and a person that was joined away shows again once a new line has it.
 * Both windows do this: this one at once, the other through the event.
 */
export function freezeJoins(): void {
  const joins = Object.values(useTranscriptStore.getState().speakerJoins);
  if (joins.length === 0) return;
  // The backend forgets them too: what is decided about the new "Speaker 2" is about a new person.
  for (const { from } of joins) if (from.speaker_tag) setSpeakerJoined(from.speaker_tag, null).catch(() => {});
  freezeJoinsHere();
  notify({ ids: [], to: null, freeze: true });
}

/** The other window's join, held here the same way: the lines move, this window's stats follow, nothing echoes back. */
function applyJoinEvent(join: NonNullable<LineSpeakerChangedEvent["join"]>): void {
  const transcript = useTranscriptStore.getState();
  const before = shownSpeakers();
  const fromKey = speakerKeyOfLine(join.from);
  if (join.undone) {
    transcript.undoJoin(join.from);
    useSpeakerStore.getState().setJoined(fromKey, null);
  } else {
    transcript.joinSpeaker(join.from, join.to);
    if (!(joinKey(join.from) in useTranscriptStore.getState().speakerJoins)) return;
    useSpeakerStore.getState().setJoined(fromKey, speakerKeyOfLine(join.to));
  }
  moveCountedSince(before, movedSince(before));
}

/** The other window's change to lines: held here the same way (no stats move here, no echo back). */
export function applyLineSpeakerEvent(event: LineSpeakerChangedEvent): void {
  if (event.origin === WINDOW_INSTANCE) return;
  if (event.freeze) return freezeJoinsHere();
  if (event.join) return applyJoinEvent(event.join);
  if (event.person) useSpeakerStore.getState().addManualPerson(event.person);
  const transcript = useTranscriptStore.getState();
  if (event.to) transcript.setLineSpeaker(event.ids, event.to);
  else transcript.undoLineSpeaker(event.ids);
  revealJoinedInUse();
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
