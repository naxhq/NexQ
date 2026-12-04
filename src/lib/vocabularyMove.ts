// One vocabulary (3.4.0): the keyterms typed in the Deepgram settings move into the top of the global
// Vocabulary, once. The move runs in the backend (`move_keyterms_to_vocabulary`: the list is read and replaced
// in one transaction, src-tauri/src/vocabulary.rs `plan_keyterm_move`). This is its TypeScript twin: the same
// pure function over the same vectors (src/contracts/vectors/keyterm_move.json), which the tests use as the
// spec and as the stand-in for the backend.
//
// What Deepgram receives does not change: before, the backend sent the Deepgram keyterms first and the
// vocabulary after them (vocabulary.rs `deepgram_keyterms`: merge(own, vocabulary), first spelling wins,
// case-insensitive). With the keyterms at the top of the global list the same merge gives the same
// terms in the same order (when the meeting's workspace has terms of its own, those come first, as
// they always did for the vocabulary).
import { cleanTerm, MAX_TERMS_PER_LIST, termKey } from "./vocabulary";

export interface KeytermMovePlan {
  /** The whole global list to save: the keyterms first, then the terms it already had. */
  terms: string[];
  /** How many keyterms are now in the list (the ones that were already there count). */
  moved: number;
  /**
   * Keyterms that could not be stored, in their order: the list was full ("the cap"), or the
   * term was empty, over 100 characters or held control characters. Named once in a notice.
   */
  overflow: string[];
}

/**
 * `keyterms` are the saved Deepgram keyterms in their order; `global` is the global vocabulary now.
 * Keyterms are cleaned like any vocabulary term and deduplicated without regard to case (the first
 * spelling wins, so a keyterm's spelling replaces the one already in the list). The list holds up to
 * `MAX_TERMS_PER_LIST`; a keyterm that would not fit is left out and reported, never one of the terms
 * the person already had.
 */
export function planKeytermMove(keyterms: readonly string[], global: readonly string[]): KeytermMovePlan {
  const overflow: string[] = [];
  const front: string[] = [];
  const frontKeys = new Set<string>();
  for (const raw of keyterms) {
    const cleaned = cleanTerm(raw);
    if ("problem" in cleaned) {
      const shown = raw.trim();
      if (shown) overflow.push(shown);
      continue;
    }
    const key = termKey(cleaned.term);
    if (frontKeys.has(key)) continue;
    frontKeys.add(key);
    front.push(cleaned.term);
  }
  const rest = global.filter((t) => !frontKeys.has(termKey(t)));
  const room = Math.max(0, MAX_TERMS_PER_LIST - rest.length);
  const kept = front.slice(0, room);
  for (const term of front.slice(room)) overflow.push(term);
  return { terms: [...kept, ...rest], moved: kept.length, overflow };
}
