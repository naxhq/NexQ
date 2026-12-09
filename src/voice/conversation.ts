import type { VoiceTurn } from "../lib/types";

/**
 * The question window's copy of the conversation, kept in step with the backend's events. A turn event
 * carries the whole turn (the backend's text wins); a token event adds to the answer being written.
 */

/** The list with `turn` at `index` (a new turn is added at the end). */
export function applyTurn(list: VoiceTurn[], index: number, turn: VoiceTurn): VoiceTurn[] {
  const at = list.findIndex((t) => t.request_id === turn.request_id);
  if (at >= 0) return list.map((t, i) => (i === at ? turn : t));
  if (index >= list.length) return [...list, turn];
  // An index the window doesn't have yet (it opened mid-way): put it where the backend says.
  const next = [...list];
  next.splice(index, 0, turn);
  return next;
}

/** The list with `delta` added to the answer of `requestId` (unknown ids change nothing). */
export function applyToken(list: VoiceTurn[], requestId: string, delta: string): VoiceTurn[] {
  const at = list.findIndex((t) => t.request_id === requestId);
  if (at < 0 || !delta) return list;
  return list.map((t, i) => (i === at ? { ...t, answer: t.answer + delta, status: t.status === "searching" ? "answering" : t.status } : t));
}
