// The logic of the review "Who spoke in this meeting?": what each row starts as, which rows change something,
// and the decisions that saving sends. Pure functions, so every rule is tested without the dialog.
import type { PersonInfo, RecognizeReview, ReviewCandidate, ReviewDecision, ReviewSpeaker } from "./types";
import { defaultRemoteSpeakerName } from "./speakerLabels";

/** The value of the person choice that means "someone new" (no person has this id). */
export const NEW_PERSON = "__new__";

/** The answer to "There is already a Lucia. Same person?": a person's id (the same person), or this. */
export const DIFFERENT_PERSON = "__different__";

/** What the person decided for one row. */
export interface RowState {
  /** The row is applied when the review is saved. */
  include: boolean;
  /** The person this speaker is: an existing person's id, or `NEW_PERSON`. */
  pick: string;
  /** The name of a new person (what the field shows). */
  name: string;
  /** The answer to the same-name question: the id of the person it is, `DIFFERENT_PERSON`, or null while unanswered. */
  same: string | null;
  /** This speaker is merged into another speaker of the meeting (its voice was found twice). */
  mergeInto: string | null;
}

export type RowStates = Record<string, RowState>;

/** A name compared without case, accents or extra spaces ("  Lucia  Dettori" is "lucia dettori"). */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** "Speaker 3" and other numbered names nobody chose: not a name to make a person of. */
export function isDefaultLabel(speaker: Pick<ReviewSpeaker, "speaker_id" | "label">): boolean {
  const label = speaker.label.trim();
  if (!label) return true;
  const tag = /^them:(.+)$/.exec(speaker.speaker_id)?.[1];
  if (tag && label === defaultRemoteSpeakerName(tag)) return true;
  // A word and a number, in any language ("Sprecher 2", "Intervenant 3"), is a counter, not a name.
  return /^\p{L}+\s*\d+$/u.test(label);
}

/** Candidates are shown at most two at a time. */
export function topCandidates(speaker: ReviewSpeaker): ReviewCandidate[] {
  return speaker.candidates.slice(0, 2);
}

/** The people (of the whole list) a typed name could be: the same full name, or the same first name when one word is typed. */
export function peopleNamed(typed: string, people: PersonInfo[]): PersonInfo[] {
  const wanted = normalizeName(typed);
  if (!wanted) return [];
  const oneWord = !wanted.includes(" ");
  return people.filter((p) => {
    if (p.is_self) return false;
    const name = normalizeName(p.name);
    return name === wanted || (oneWord && name.split(" ")[0] === wanted);
  });
}

/** A person someone typed a name like: id and the name to show. */
export interface NameMatch {
  person_id: string;
  name: string;
}

/**
 * The existing people a new person's name could be the same as. The backend's own matches for the speaker's label
 * count while the field still holds that label; a name typed since is looked for in the people list.
 */
export function sameNameMatches(speaker: ReviewSpeaker, typed: string, people: PersonInfo[]): NameMatch[] {
  const found = new Map<string, NameMatch>();
  for (const p of peopleNamed(typed, people)) found.set(p.id, { person_id: p.id, name: p.name });
  if (normalizeName(typed) === normalizeName(speaker.label)) {
    for (const m of speaker.name_matches) {
      if (!found.has(m.person_id)) found.set(m.person_id, { person_id: m.person_id, name: m.label });
    }
  }
  return [...found.values()];
}

/** The speaker this one is merged into when two voices sound alike: the one with more talk time keeps the name. */
export function mergeTarget(review: RecognizeReview, speaker: ReviewSpeaker): ReviewSpeaker | null {
  const byId = new Map(review.speakers.map((s) => [s.speaker_id, s]));
  for (const pair of review.same_voice) {
    const other = pair.a === speaker.speaker_id ? byId.get(pair.b) : pair.b === speaker.speaker_id ? byId.get(pair.a) : undefined;
    if (!other || other.status === "you" || speaker.status === "you") continue;
    // The quieter of the two offers the merge, so a pair is mentioned once.
    if (other.talk_ms > speaker.talk_ms || (other.talk_ms === speaker.talk_ms && other.speaker_id < speaker.speaker_id)) return other;
  }
  return null;
}

/** Rows that can be changed here: the others are shown for information (confirmed, you, no voice). */
export function isActionable(speaker: ReviewSpeaker): boolean {
  return speaker.status === "clear" || speaker.status === "close" || speaker.status === "none";
}

/** Where each row starts, before the person touches anything. */
export function initialRows(review: RecognizeReview, people: PersonInfo[]): RowStates {
  const rows: RowStates = {};
  for (const s of review.speakers) {
    const first = s.candidates[0];
    if (s.status === "clear" || s.status === "close") {
      rows[s.speaker_id] = { include: !!first, pick: first?.person_id ?? NEW_PERSON, name: s.label, same: null, mergeInto: null };
    } else if (s.status === "none") {
      // A numbered name is not worth saving; a name someone gave is, unless it may be a person NexQ already knows (asked first).
      const asked = sameNameMatches(s, s.label, people).length > 0;
      rows[s.speaker_id] = { include: !isDefaultLabel(s) && !asked, pick: NEW_PERSON, name: s.label, same: null, mergeInto: null };
    } else {
      rows[s.speaker_id] = { include: false, pick: NEW_PERSON, name: s.label, same: null, mergeInto: null };
    }
  }
  return rows;
}

/** The question a new person's row asks, when its name may be a person that exists (null when it asks nothing). */
export function sameNameQuestion(speaker: ReviewSpeaker, row: RowState, people: PersonInfo[]): NameMatch[] | null {
  if (!isActionable(speaker) || row.pick !== NEW_PERSON || row.mergeInto) return null;
  const matches = sameNameMatches(speaker, row.name, people);
  return matches.length > 0 ? matches : null;
}

/** An included row still waits for an answer to its same-name question. */
export function isUnanswered(speaker: ReviewSpeaker, row: RowState, people: PersonInfo[]): boolean {
  if (!row.include || !sameNameQuestion(speaker, row, people)) return false;
  const matches = sameNameMatches(speaker, row.name, people);
  return !(row.same === DIFFERENT_PERSON || matches.some((m) => m.person_id === row.same));
}

/** The decision for one row, or null when saving leaves the speaker as it is. */
export function decisionFor(speaker: ReviewSpeaker, row: RowState, people: PersonInfo[]): ReviewDecision | null {
  if (!row.include || !isActionable(speaker)) return null;
  if (row.mergeInto) return { speaker_id: speaker.speaker_id, action: "merge_speaker", into_speaker_id: row.mergeInto };
  if (row.pick !== NEW_PERSON) {
    // Already this person: nothing to change.
    if (row.pick === speaker.person_id) return null;
    return { speaker_id: speaker.speaker_id, action: "person", person_id: row.pick };
  }
  const name = row.name.trim();
  if (!name) return null;
  const matches = sameNameMatches(speaker, name, people);
  const same = matches.find((m) => m.person_id === row.same);
  // Same person: link the one that exists. Different person (or nobody to confuse it with): a new person.
  if (same) return { speaker_id: speaker.speaker_id, action: "person", person_id: same.person_id };
  return { speaker_id: speaker.speaker_id, action: "new", name };
}

/** One decision per row that changes something; the rest are left out. */
export function buildDecisions(review: RecognizeReview, rows: RowStates, people: PersonInfo[]): ReviewDecision[] {
  const out: ReviewDecision[] = [];
  for (const s of review.speakers) {
    const row = rows[s.speaker_id];
    if (!row) continue;
    const decision = decisionFor(s, row, people);
    if (decision) out.push(decision);
  }
  return out;
}

/** How the review's speakers split up, for the counts under the title. */
export function reviewCounts(review: RecognizeReview): { speakers: number; recognized: number; fresh: number; check: number } {
  let recognized = 0;
  let fresh = 0;
  let check = 0;
  for (const s of review.speakers) {
    if (s.status === "clear" || s.status === "confirmed" || s.status === "you") recognized += 1;
    else if (s.status === "none") fresh += 1;
    else if (s.status === "close") check += 1;
  }
  return { speakers: review.speakers.length, recognized, fresh, check };
}

/** The review's speakers by talk time, most first (the backend sends them that way; this keeps it so). */
export function speakersByTalk(review: RecognizeReview): ReviewSpeaker[] {
  return [...review.speakers].sort((a, b) => b.talk_ms - a.talk_ms);
}
