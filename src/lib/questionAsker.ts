// Who asked a detected question. A question remembers the speaker's key (`them:S2`, `speaker_0`...),
// never a name: the name is looked up in the speaker store when the card is drawn and when an answer
// is requested, so a name typed or matched after the question was heard still shows and still counts.
//
// Rule: a person with a name of their own is always named. An unnamed person ("Speaker 2") is named
// only when two or more people speak on that side of the call, where "Speaker 2 asked" tells them
// apart. A side with one unnamed voice (a 1:1 interview, one room) says nothing extra: "Them asked"
// would be noise on every card.

import { useMemo } from "react";
import type { TFunction } from "i18next";
import type { SpeakerIdentity } from "./types";
import { effectiveSpeakerKey, joinedTargetKey } from "./speakerLabels";
import { speakerDisplayName, FIXED_SPEAKER_NAMES } from "./displayNames";
import { sameQuestion } from "./autoAnswer";
import { useSpeakerStore } from "../stores/speakerStore";

const NUMBERED_DEFAULT = /^Speaker \d+$/;
const FIXED_IDS = new Set(["you", "them", "room"]);

/** The person who asked, as the speaker store knows them now. */
export interface Asker {
  /** Speaker-store id of the person. */
  key: string;
  /** The saved name, in English for a default ("Speaker 2"): what the model reads. On screen use `askerDisplayName`. */
  name: string;
  /** The person has a name of their own (typed, or matched from speaker memory). */
  named: boolean;
  /** The person's color dot, when the store has one. */
  color?: string;
}

interface LineSpeaker {
  speaker: string;
  speaker_id?: string;
  speaker_tag?: string;
}

/**
 * The speaker-store key of the person who said a line from the other side: `them:S2` for a tagged
 * line of an online call, the diarized `speaker_N` in person, else `them` / `room`. Null for your own
 * line and for a line whose speaker is not known yet.
 */
export function askerKeyOf(seg: LineSpeaker): string | null {
  if (seg.speaker === "User") return null;
  const key = effectiveSpeakerKey(seg);
  return key === "you" || key === "__pending" || key === "" ? null : key;
}

function isDefaultName(key: string, name: string): boolean {
  if (NUMBERED_DEFAULT.test(name)) return true;
  return FIXED_IDS.has(key) && name === FIXED_SPEAKER_NAMES[key as keyof typeof FIXED_SPEAKER_NAMES];
}

/** Which side a speaker is on: the remote tags of an online call, or the diarized people of a room. */
function sideOf(key: string): "remote" | "room" | null {
  if (key.startsWith("them:")) return "remote";
  return FIXED_IDS.has(key) ? null : "room";
}

/** The asker for `key` now, or null when the card should say nothing extra (see the rule above). */
export function resolveAsker(asked: string | null | undefined, speakers: Record<string, SpeakerIdentity>): Asker | null {
  if (!asked) return null;
  // A question by someone whose lines were all moved to another person is that person's.
  const key = joinedTargetKey(asked, speakers);
  const speaker = speakers[key];
  const name = speaker?.display_name.trim();
  if (!speaker || !name) return null;
  const color = speaker.color;
  if (!isDefaultName(key, name)) return { key, name, named: true, color };
  const side = sideOf(key);
  if (!side) return null;
  const people = Object.keys(speakers).filter((k) => sideOf(k) === side && !speakers[k].joined_into).length;
  return people >= 2 ? { key, name, named: false, color } : null;
}

/** The name to draw: the catalog's text for a numbered default, the name as typed otherwise. */
export function askerDisplayName(asker: Asker, t: TFunction): string {
  return speakerDisplayName(asker.name, t, asker.key);
}

/** The asker of a question card, reactive: a rename or a speaker-memory match updates it at once. */
export function useAsker(key: string | null | undefined): Asker | null {
  const speakers = useSpeakerStore((s) => s.speakers);
  return useMemo(() => resolveAsker(key, speakers), [key, speakers]);
}

interface TrackedLike {
  text: string;
  speakerKey?: string | null;
  assisted: boolean;
  heldBack?: boolean;
}

/**
 * The name to send with a request for an answer, or undefined. Only an Assist answer to a question
 * the panel tracked carries one: the question you clicked or Auto-Answer sent, matched by its words.
 * Nothing when no question is given (the backend then answers the question it detected itself, which
 * may not be the open card's), for typed questions, picked lines and the other actions.
 */
export function askedByForRequest(
  mode: string,
  customQuestion: string | undefined,
  questions: readonly TrackedLike[],
  speakers: Record<string, SpeakerIdentity>,
): string | undefined {
  if (mode !== "Assist" || !customQuestion) return undefined;
  const tracked = questions.find((q) => sameQuestion(q.text, customQuestion));
  return resolveAsker(tracked?.speakerKey, speakers)?.name;
}
