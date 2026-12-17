// Remote speaker tags: Deepgram diarization tells the people on the other
// side of an online call apart ("S1", "S2"...). Their lines keep speaker
// "Them" / speaker_id "them" (stats, filters, question detection and routing
// are unchanged) and carry `speaker_tag`; names live in the speaker store and
// meeting_speakers under `them:<tag>`.

import { REMOTE_SPEAKER_COLORS } from "./speakerColors";
import type { Speaker, SpeakerIdentity } from "./types";

/** Speaker-store / meeting_speakers id under which a remote tag's name is kept. */
export function remoteSpeakerId(tag: string): string {
  return `them:${tag}`;
}

/** Label of a remote tag nobody renamed: "S2" → "Speaker 2". English, as saved; on screen use remoteSpeakerDisplayName (lib/displayNames.ts). */
export function defaultRemoteSpeakerName(tag: string): string {
  const n = /^S(\d+)$/.exec(tag);
  return n ? `Speaker ${n[1]}` : tag;
}

/** One quiet, stable color per remote person (by tag number). */
export function remoteSpeakerColor(tag: string): string {
  const n = /^S(\d+)$/.exec(tag);
  const index = n ? Math.max(0, parseInt(n[1], 10) - 1) : 0;
  return REMOTE_SPEAKER_COLORS[index % REMOTE_SPEAKER_COLORS.length];
}

/** `speakers` with `speakerKey` named `name` (a remote tag gets its entry if missing). */
export function withSpeakerName(
  speakers: SpeakerIdentity[] | undefined,
  speakerKey: string,
  name: string,
): SpeakerIdentity[] {
  const list = speakers ?? [];
  if (list.some((s) => s.id === speakerKey)) {
    return list.map((s) => (s.id === speakerKey ? { ...s, display_name: name } : s));
  }
  return [
    ...list,
    {
      id: speakerKey,
      display_name: name,
      source: "remote_tag",
      color: remoteSpeakerColor(speakerKey.replace(/^them:/, "")),
      stats: { segment_count: 0, word_count: 0, talk_time_ms: 0, last_spoke_ms: 0 },
    },
  ];
}

/** What a line says about who spoke it: as saved, and the edits a saved meeting may have put on it. */
export interface SpeakerFields {
  speaker: string;
  speaker_id?: string;
  speaker_tag?: string;
  /** Saved meetings: a side set by hand; the line then has no person of its own. */
  edited_speaker?: string | null;
  /** Saved meetings: the line was given to this person of the meeting (their speaker key: `them:S8`, `speaker_1`). */
  edited_speaker_key?: string | null;
}

/** The speaker, speaker id and tag a line reads as. */
export interface LineIdentity {
  speaker: Speaker;
  speaker_id?: string;
  speaker_tag?: string;
}

/**
 * What a person's key means on a line: the speaker id and tag the line carries when it reads as that person's.
 * A remote voice is `them` with its tag; a diarized person is its own id (`speaker_1` is the tag "S2").
 * Mirrors `key_parts` in `src-tauri/src/db/transcript.rs`.
 */
export function keyParts(key: string): { speaker_id: string; speaker_tag?: string } {
  if (key.startsWith("them:")) return { speaker_id: "them", speaker_tag: key.slice("them:".length) };
  if (key.startsWith("manual_")) return { speaker_id: key, speaker_tag: key.slice("manual_".length) };
  const n = /^speaker_(\d+)$/.exec(key);
  return n ? { speaker_id: key, speaker_tag: `S${Number(n[1]) + 1}` } : { speaker_id: key };
}

/**
 * The speaker, speaker id and tag a saved line reads as: the person it was given to, else its own. A side set by
 * hand drops the id and the tag. The line itself is never rewritten; `original` reads it as it was saved.
 * Mirrors the readers in `db::transcript`.
 */
export function lineIdentity(seg: SpeakerFields, original = false): LineIdentity {
  const own = { speaker: seg.speaker as Speaker, speaker_id: seg.speaker_id, speaker_tag: seg.speaker_tag };
  if (original) return own;
  const side = (seg.edited_speaker || seg.speaker) as Speaker;
  if (seg.edited_speaker_key) return { speaker: side, ...keyParts(seg.edited_speaker_key) };
  if (seg.edited_speaker) return { speaker: side };
  return own;
}

/**
 * The remote-speaker key (`them:S1`) of a tagged line from the other side of
 * an online call, or null (untagged, or an in-person line whose diarized
 * speaker_id names the person itself).
 */
export function remoteKeyOf(seg: SpeakerFields, original = false): string | null {
  const { speaker, speaker_id, speaker_tag } = lineIdentity(seg, original);
  if (!speaker_tag || speaker === "User") return null;
  const id = speaker_id ?? "them";
  return id === "them" ? remoteSpeakerId(speaker_tag) : null;
}

/**
 * The person a line belongs to, as the Speakers tab and its timeline group them: a tagged remote
 * voice by its `them:<tag>` key, a diarized person by speaker_id, else the side ("you" / "them").
 */
export function effectiveSpeakerKey(seg: SpeakerFields): string {
  const remote = remoteKeyOf(seg);
  if (remote) return remote;
  const { speaker, speaker_id } = lineIdentity(seg);
  if (speaker_id) return speaker_id;
  if (speaker === "User") return "you";
  if (speaker === "Them") return "them";
  return speaker;
}

/**
 * Speaker label for AI context: a diarized line goes by its person's name
 * ("Erin", else "Speaker 2") so the model can attribute statements; every
 * other line keeps its speaker ("User" / "Them").
 */
export function assistSpeakerLabel(
  seg: SpeakerFields,
  nameOf: (speakerKey: string) => string | undefined,
): string {
  const { speaker, speaker_id, speaker_tag } = lineIdentity(seg);
  if (!speaker_tag || speaker === "User") return speaker;
  const key = remoteKeyOf(seg) ?? speaker_id;
  return (key && nameOf(key)) || defaultRemoteSpeakerName(speaker_tag);
}

/**
 * The person `key` is shown as: itself, or, when all its lines were moved to another person (`joined_into`),
 * that person, and so on down the chain (a loop stops where it came round).
 */
export function joinedTargetKey(key: string, speakers: Record<string, SpeakerIdentity>): string {
  let current = key;
  const seen = new Set<string>();
  while (!seen.has(current)) {
    seen.add(current);
    const next = speakers[current]?.joined_into;
    if (!next || !(next in speakers)) break;
    current = next;
  }
  return current;
}
