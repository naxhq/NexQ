// Giving the lines of a SAVED meeting to another person of that meeting, by hand.
//
// A line keeps the speaker it was saved with (`speaker_id`, `speaker_tag`); the move is stored beside it as
// `edited_speaker_key`, the target's speaker key as in `meeting_speakers` (`them:S8` for a voice on the other side of
// an online call, `speaker_1` for a person in the room). Every reader of the line goes through `lineIdentity`
// (speakerLabels.ts), so it reads as the target's. A move is an edit like any other: it is one `LineChange`
// per saved line, sent in one batch, so it is one step of Undo, and "Restore all edits" brings it back.
//
// This is the pure part: which lines can move, who they belong to, and the changes a move makes. The live
// meeting has its own flow (lineSpeaker.ts, which keeps its answers in the live stores).

import type { SpeakerIdentity, TranscriptLineEdit, TranscriptSegment } from "./types";
import { SPEAKER_COLORS } from "./speakerColors";
import { defaultRemoteSpeakerName, lineIdentity, remoteSpeakerColor, remoteSpeakerId } from "./speakerLabels";

/** What one saved line is changed to. `null` puts the original back. */
export interface PlannedChange {
  segment_id: string;
  edit: TranscriptLineEdit | null;
}

/**
 * Whether a saved line can be given to another person: a line of the other side. Lines of "you", of the room,
 * and those still waiting for their speaker cannot.
 */
export function canGiveLine(seg: Pick<TranscriptSegment, "speaker" | "speaker_id" | "edited_speaker">): boolean {
  if (seg.speaker === "User" || seg.edited_speaker === "User") return false;
  const id = seg.speaker_id ?? "them";
  return id !== "you" && id !== "room" && id !== "__pending";
}

/**
 * The person (speaker key) a line of the other side belongs to now: `them:S2`, `speaker_1`, or null when it has no
 * speaker of its own (an untagged line). `original` reads the line as it was saved, without a move.
 */
export function personKeyOf(seg: TranscriptSegment, original = false): string | null {
  const { speaker_id, speaker_tag } = lineIdentity(seg, original);
  const id = speaker_id ?? "them";
  // A transcript made again from one track gives "unknown" to a line it found no speaker for: no speaker of its own.
  if (id === "them" || id === "unknown") return speaker_tag ? remoteSpeakerId(speaker_tag) : null;
  return id;
}

/** The changes that give `ids` (saved lines) to the person `target`; lines that cannot move, or are already theirs, are left out. */
export function planMove(transcript: readonly TranscriptSegment[], ids: Iterable<string>, target: string): PlannedChange[] {
  const wanted = new Set(ids);
  const changes: PlannedChange[] = [];
  for (const seg of transcript) {
    if (!wanted.has(seg.id) || !canGiveLine(seg)) continue;
    if (personKeyOf(seg) === target) continue;
    // Given back to the person the line was saved with: the move is dropped instead of stored.
    const key = personKeyOf(seg, true) === target ? null : target;
    const edit: TranscriptLineEdit = {
      edited_text: seg.edited_text ?? null,
      hidden: !!seg.hidden,
      edited_speaker: seg.edited_speaker ?? null,
      edited_speaker_key: key,
    };
    const empty = edit.edited_text == null && !edit.hidden && edit.edited_speaker == null && key == null;
    changes.push({ segment_id: seg.id, edit: empty ? null : edit });
  }
  return changes;
}

/** The saved lines of the other side that belong to `key` (null: those with no speaker of their own), hidden ones too. */
export function idsOfPerson(transcript: readonly TranscriptSegment[], key: string | null): string[] {
  const ids: string[] = [];
  for (const seg of transcript) {
    if (canGiveLine(seg) && personKeyOf(seg) === key) ids.push(seg.id);
  }
  return ids;
}

/** How many lines of `key` count (a removed line does not). */
export function countOfPerson(transcript: readonly TranscriptSegment[], key: string | null): number {
  let n = 0;
  for (const seg of transcript) {
    if (!seg.hidden && canGiveLine(seg) && personKeyOf(seg) === key) n++;
  }
  return n;
}

/**
 * The speakers (keys) of the other side whose lines were all given to others by hand: a line was saved under the
 * key, a person moved it away, and no visible line reads as the key now. A speaker with no line saved under it
 * (a voice print on a meeting whose lines carry no tags) is never here.
 */
export function speakersEmptiedByMoves(transcript: readonly TranscriptSegment[]): Set<string> {
  const movedAway = new Set<string>();
  const readAs = new Set<string>();
  for (const seg of transcript) {
    if (!seg.is_final || seg.speaker === "User") continue;
    const own = canGiveLine({ speaker: seg.speaker, speaker_id: seg.speaker_id, edited_speaker: undefined }) ? personKeyOf(seg, true) : null;
    const now = personKeyOf(seg);
    if (own && now !== own) movedAway.add(own);
    if (!seg.hidden && canGiveLine(seg) && now) readAs.add(now);
  }
  for (const key of readAs) movedAway.delete(key);
  return movedAway;
}

/** A person of the meeting that lines can be given to. */
export interface MovePerson {
  key: string;
  /** The name as saved (English default or as typed): show it with `speakerDisplayName`. */
  name: string;
  color: string;
  /** How many lines they have now. */
  count: number;
}

function savedName(key: string): string {
  if (key.startsWith("them:")) return defaultRemoteSpeakerName(key.slice("them:".length));
  const n = /^speaker_(\d+)$/.exec(key);
  return n ? `Speaker ${Number(n[1]) + 1}` : key;
}

function colorOf(key: string, index: number): string {
  if (key.startsWith("them:")) return remoteSpeakerColor(key.slice("them:".length));
  return SPEAKER_COLORS[index % SPEAKER_COLORS.length];
}

/**
 * The people of the meeting who have lines on the other side, in the order they first speak: the choices of
 * "who said this?". A speaker left with no lines is not one (Undo brings it back); its saved row stays in the meeting.
 * Names and colors are the meeting's saved ones, else a default.
 */
export function peopleOfMeeting(transcript: readonly TranscriptSegment[], speakers: readonly SpeakerIdentity[] | undefined): MovePerson[] {
  const saved = new Map((speakers ?? []).map((s) => [s.id, s]));
  const counts = new Map<string, number>();
  for (const seg of transcript) {
    if (seg.hidden || !canGiveLine(seg)) continue;
    const key = personKeyOf(seg);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([key, count], i) => {
    const row = saved.get(key);
    return { key, name: row?.display_name?.trim() || savedName(key), color: row?.color ?? colorOf(key, i), count };
  });
}
