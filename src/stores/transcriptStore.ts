import { create } from "zustand";
import type { TranscriptSegment } from "../lib/types";

/**
 * How long interim text stays without an update. Not every interim gets a
 * final: a provider can take its guess back, a connection can drop, and a
 * restarted pipeline can't finish a line under its old id. A final that does
 * arrive later still adds the line.
 */
export const INTERIM_LIFETIME_MS = 10_000;

/** When each open interim last changed, by segment id. */
const interimUpdatedAt = new Map<string, number>();

/** Who a line belongs to, as the pair the backend saves: `speaker_id` and `speaker_tag` go together. */
export interface LineSpeaker {
  speaker_id: string;
  speaker_tag?: string;
}

/**
 * A speaker given to one line by hand. `detected` is who the pipeline last said the line was (kept
 * up to date each time the line arrives again), so Undo can put that back.
 */
export interface LineSpeakerOverride {
  to: LineSpeaker;
  detected: LineSpeaker;
}

/** The pair a line carries now: the detected speaker, or what a correction or a join made of it. */
export function lineSpeakerOf(segment: TranscriptSegment): LineSpeaker {
  const speaker_id = segment.speaker_id ?? (segment.speaker === "User" ? "you" : "them");
  return segment.speaker_tag === undefined ? { speaker_id } : { speaker_id, speaker_tag: segment.speaker_tag };
}
const speakerOf = lineSpeakerOf;

export function sameSpeaker(a: LineSpeaker, b: LineSpeaker): boolean {
  return a.speaker_id === b.speaker_id && (a.speaker_tag ?? "") === (b.speaker_tag ?? "");
}

/**
 * All lines of one person moved to another ("Actually this is Alice"). Lines of `from` that arrive later
 * go to `to` as well. Undoing it deletes the join and every line is worked out again.
 */
export interface SpeakerJoin {
  from: LineSpeaker;
  to: LineSpeaker;
}

/** The key of a person in `speakerJoins`: id and tag, a missing tag the same as an empty one (like `sameSpeaker`). */
export function joinKey(speaker: LineSpeaker): string {
  return `${speaker.speaker_id}\u0000${speaker.speaker_tag ?? ""}`;
}

/** Who `speaker` is after the joins: followed one after the other, and never endlessly (a loop stops where it came round). */
export function resolveJoined(speaker: LineSpeaker, joins: Record<string, SpeakerJoin>): LineSpeaker {
  let current = speaker;
  const seen = new Set<string>();
  for (;;) {
    const key = joinKey(current);
    if (seen.has(key)) return current;
    seen.add(key);
    const join = joins[key];
    if (!join) return current;
    current = join.to;
  }
}

/** The joins that lead from `speaker` to who it is shown as, in order (the last one is the one Undo takes back). */
export function joinChain(speaker: LineSpeaker, joins: Record<string, SpeakerJoin>): SpeakerJoin[] {
  const chain: SpeakerJoin[] = [];
  const seen = new Set<string>();
  let current = speaker;
  for (;;) {
    const key = joinKey(current);
    if (seen.has(key)) return chain;
    seen.add(key);
    const join = joins[key];
    if (!join) return chain;
    chain.push(join);
    current = join.to;
  }
}

/** The speaker the pipeline said a stored line is: not what a correction or a join shows. */
function detectedOf(
  segment: TranscriptSegment,
  overrides: Record<string, LineSpeakerOverride>,
  joinedDetected: Record<string, LineSpeaker>,
): LineSpeaker {
  return overrides[segment.id]?.detected ?? joinedDetected[segment.id] ?? speakerOf(segment);
}

/** Who a line is shown as, given what the pipeline said (`detected`): its own correction first, then the joins. */
export function shownSpeakerFor(id: string, detected: LineSpeaker): LineSpeaker {
  const { speakerOverrides, speakerJoins } = useTranscriptStore.getState();
  const override = speakerOverrides[id];
  return resolveJoined(override ? override.to : detected, speakerJoins);
}

/** `segment` with `speaker` as its speaker id and tag (a line without a tag loses the key, it is not sent as undefined). */
function withSpeaker(segment: TranscriptSegment, speaker: LineSpeaker): TranscriptSegment {
  const { speaker_tag: _tag, ...rest } = segment;
  return { ...rest, speaker_id: speaker.speaker_id, ...(speaker.speaker_tag !== undefined ? { speaker_tag: speaker.speaker_tag } : {}) };
}

function corrections(state: { speakerOverrides: Record<string, LineSpeakerOverride>; speakerJoins: Record<string, SpeakerJoin>; joinedDetected: Record<string, LineSpeaker> }): Corrections {
  return { overrides: state.speakerOverrides, joins: state.speakerJoins, joinedDetected: state.joinedDetected };
}

interface Corrections {
  overrides: Record<string, LineSpeakerOverride>;
  joins: Record<string, SpeakerJoin>;
  joinedDetected: Record<string, LineSpeaker>;
}

/**
 * A line that arrives (again): it carries the person it was given to by hand, else who its person was joined
 * into. The pair it arrives with is what the pipeline says, so that is the new `detected`.
 */
function withCorrections(
  segment: TranscriptSegment,
  { overrides, joins, joinedDetected }: Corrections,
): { segment: TranscriptSegment; overrides: Record<string, LineSpeakerOverride>; joinedDetected: Record<string, LineSpeaker> } {
  const detected = speakerOf(segment);
  const found = overrides[segment.id];
  const shown = resolveJoined(found ? found.to : detected, joins);
  const nextOverrides =
    found && !sameSpeaker(found.detected, detected) ? { ...overrides, [segment.id]: { ...found, detected } } : overrides;
  let nextJoined = joinedDetected;
  const moved = !found && !sameSpeaker(shown, detected);
  const known = joinedDetected[segment.id];
  if (moved && (!known || !sameSpeaker(known, detected))) nextJoined = { ...joinedDetected, [segment.id]: detected };
  else if (!moved && known) {
    nextJoined = { ...joinedDetected };
    delete nextJoined[segment.id];
  }
  return {
    segment: found || moved ? withSpeaker(segment, shown) : segment,
    overrides: nextOverrides,
    joinedDetected: nextJoined,
  };
}

/** Every stored line worked out again from what the pipeline said, the corrections and the joins. */
function recomputeAll(
  segments: TranscriptSegment[],
  { overrides, joins, joinedDetected }: Corrections,
): { segments: TranscriptSegment[]; joinedDetected: Record<string, LineSpeaker> } {
  const nextJoined = { ...joinedDetected };
  const next = segments.map((s) => {
    const override = overrides[s.id];
    const detected = override?.detected ?? nextJoined[s.id] ?? speakerOf(s);
    const shown = resolveJoined(override ? override.to : detected, joins);
    if (override || sameSpeaker(shown, detected)) delete nextJoined[s.id];
    else nextJoined[s.id] = detected;
    return sameSpeaker(speakerOf(s), shown) ? s : withSpeaker(s, shown);
  });
  return { segments: next, joinedDetected: nextJoined };
}

/** A line may come out this much later than one spoken after it. More means another clock. */
const LATE_LINE_MS = 90_000;

/** A new line goes where it was spoken: one side's text can come out after a later line of the other side. */
function insertByTime(segments: TranscriptSegment[], line: TranscriptSegment): TranscriptSegment[] {
  let at = segments.length;
  while (at > 0) {
    const later = segments[at - 1].timestamp_ms - line.timestamp_ms;
    if (!(later > 0 && later <= LATE_LINE_MS)) break;
    at -= 1;
  }
  return [...segments.slice(0, at), line, ...segments.slice(at)];
}

interface TranscriptState {
  segments: TranscriptSegment[];
  searchQuery: string;
  autoScroll: boolean;
  selectedSegmentIds: string[];
  /**
   * Lines whose speaker was set by hand, by segment id. A line that grows is re-sent under the same
   * id, so the correction is applied again every time it arrives. Cleared with `clearSegments`.
   */
  speakerOverrides: Record<string, LineSpeakerOverride>;
  /**
   * People whose lines all go to another person, by `joinKey` of the person that was joined away. Lines of
   * it that arrive later go to the other person too. Cleared with `clearSegments`.
   */
  speakerJoins: Record<string, SpeakerJoin>;
  /**
   * Who the pipeline said a line is, for lines shown as someone else only because of a join (a line with its
   * own correction keeps that in `speakerOverrides`). Kept up to date when the line arrives again.
   */
  joinedDetected: Record<string, LineSpeaker>;
  /** The "Who said this line?" popover is open: the live transcript must not scroll the line away. */
  speakerPopoverOpen: boolean;

  // Actions
  setSpeakerPopoverOpen: (open: boolean) => void;
  appendSegment: (segment: TranscriptSegment) => void;
  updateInterimSegment: (segment: TranscriptSegment) => void;
  clearInterimSegment: (id: string) => void;
  finalizeAllInterim: (include?: (segment: TranscriptSegment) => boolean) => void;
  dropStaleInterim: () => void;
  clearSegments: () => void;
  setSearchQuery: (query: string) => void;
  setAutoScroll: (auto: boolean) => void;
  setSelectedSegmentIds: (ids: string[]) => void;
  clearSelection: () => void;
  /** Give these lines (only these) to `to`. Giving a line back the person it was detected as removes the correction. */
  setLineSpeaker: (ids: string[], to: LineSpeaker) => void;
  /** Put the detected speaker back on these lines. */
  undoLineSpeaker: (ids: string[]) => void;
  /** All lines of `from`, and what `from` says later, go to `to`. Refused when that would go round in a circle. */
  joinSpeaker: (from: LineSpeaker, to: LineSpeaker) => void;
  /** Take back the join of `from`: its lines are their own again. */
  undoJoin: (from: LineSpeaker) => void;
  /** Make every line shown through a join a correction of its own, and clear the joins (the numbering behind them ended). */
  freezeJoins: () => void;
}

export const useTranscriptStore = create<TranscriptState>((set) => ({
  segments: [],
  searchQuery: "",
  autoScroll: true,
  selectedSegmentIds: [],
  speakerOverrides: {},
  speakerJoins: {},
  joinedDetected: {},
  speakerPopoverOpen: false,

  setSpeakerPopoverOpen: (open) => set({ speakerPopoverOpen: open }),

  appendSegment: (segment) =>
    set((state) => {
      const applied = withCorrections(segment, corrections(state));
      return { segments: insertByTime(state.segments, applied.segment), speakerOverrides: applied.overrides, joinedDetected: applied.joinedDetected };
    }),

  // Upsert by id: a final with an existing id (a line that grew) replaces it.
  // An interim extending a line that is already final only adds the interim
  // words as `pending_text`: the line keeps its final text for persistence
  // while the speaker keeps talking.
  updateInterimSegment: (segment) => {
    if (segment.turn === "removed") segment = { ...segment, text: "", hidden: true, is_final: true };
    if (segment.is_final) interimUpdatedAt.delete(segment.id);
    else interimUpdatedAt.set(segment.id, Date.now());
    set((state) => {
      const existing = state.segments.findIndex(
        (s) => s.id === segment.id
      );
      if (existing >= 0) {
        const current = state.segments[existing];
        if (current.turn === "removed" && segment.turn !== "removed") return state;
        const updated = [...state.segments];
        const replaced = current.is_final && !segment.is_final ? null : withCorrections(segment, corrections(state));
        updated[existing] = replaced ? replaced.segment : { ...current, pending_text: segment.text };
        return {
          speakerOverrides: replaced ? replaced.overrides : state.speakerOverrides,
          joinedDetected: replaced ? replaced.joinedDetected : state.joinedDetected,
          segments: updated,
          // A final can keep growing under the same ID. Do not silently add
          // those new words to a selection the user already made.
          selectedSegmentIds: segment.hidden || (segment.is_final && current.text !== segment.text)
            ? state.selectedSegmentIds.filter((id) => id !== segment.id)
            : state.selectedSegmentIds,
        };
      }
      const applied = withCorrections(segment, corrections(state));
      return { segments: insertByTime(state.segments, applied.segment), speakerOverrides: applied.overrides, joinedDetected: applied.joinedDetected };
    });
  },

  clearInterimSegment: (id) => {
    interimUpdatedAt.delete(id);
    set((state) => ({
      segments: state.segments.flatMap((segment) => {
        if (segment.id !== id) return [segment];
        if (!segment.is_final) return [];
        const { pending_text: _pending, ...confirmed } = segment;
        return [confirmed];
      }),
    }));
  },

  finalizeAllInterim: (include = () => true) =>
    set((state) => ({
      segments: state.segments.map((s) =>
        !include(s) ? s : s.is_final
          ? s.pending_text === undefined
            ? s
            : { ...s, text: s.pending_text, pending_text: undefined }
          : { ...s, is_final: true }
      ),
      selectedSegmentIds: state.selectedSegmentIds.filter((id) => {
        const line = state.segments.find((s) => s.id === id);
        return line && (!include(line) || line.pending_text === undefined || line.pending_text === line.text);
      }),
    })),

  dropStaleInterim: () =>
    set((state) => {
      const now = Date.now();
      const stale = new Set<string>();
      for (const [id, updatedAt] of interimUpdatedAt) {
        if (now - updatedAt >= INTERIM_LIFETIME_MS) stale.add(id);
      }
      if (stale.size === 0) return state;
      for (const id of stale) interimUpdatedAt.delete(id);
      return {
        segments: state.segments.flatMap((s) => {
          if (!stale.has(s.id)) return [s];
          if (!s.is_final) return [];
          const { pending_text: _pending, ...line } = s;
          return [line];
        }),
      };
    }),

  clearSegments: () => {
    interimUpdatedAt.clear();
    set({ segments: [], selectedSegmentIds: [], speakerOverrides: {}, speakerJoins: {}, joinedDetected: {} });
  },
  setSearchQuery: (query) => set({ searchQuery: query }),
  setAutoScroll: (auto) => set({ autoScroll: auto }),
  setSelectedSegmentIds: (ids) => set((state) => {
    const finals = new Set(state.segments.filter((s) => s.is_final).map((s) => s.id));
    return { selectedSegmentIds: [...new Set(ids)].filter((id) => finals.has(id)) };
  }),
  clearSelection: () => set({ selectedSegmentIds: [] }),
  setLineSpeaker: (ids, to) =>
    set((state) => {
      const overrides = { ...state.speakerOverrides };
      // A line whose correction goes away is worked out again from the detected speaker kept here.
      const joinedDetected = { ...state.joinedDetected };
      const wanted = new Set(ids);
      for (const s of state.segments) {
        if (!wanted.has(s.id)) continue;
        const detected = detectedOf(s, state.speakerOverrides, state.joinedDetected);
        // Giving a line the person it would be shown as anyway (its detected person, or who that was joined into) is no correction.
        if (sameSpeaker(resolveJoined(detected, state.speakerJoins), to)) {
          delete overrides[s.id];
          joinedDetected[s.id] = detected;
        } else {
          overrides[s.id] = { to, detected };
        }
      }
      // A line that has not arrived yet gets its correction when it does.
      for (const id of ids) if (!state.segments.some((s) => s.id === id)) overrides[id] = { to, detected: to };
      const next = recomputeAll(state.segments, { overrides, joins: state.speakerJoins, joinedDetected });
      return { ...next, speakerOverrides: overrides };
    }),

  undoLineSpeaker: (ids) =>
    set((state) => {
      const found = ids.filter((id) => state.speakerOverrides[id]);
      if (found.length === 0) return state;
      const overrides = { ...state.speakerOverrides };
      const joinedDetected = { ...state.joinedDetected };
      for (const id of found) {
        joinedDetected[id] = overrides[id].detected;
        delete overrides[id];
      }
      const next = recomputeAll(state.segments, { overrides, joins: state.speakerJoins, joinedDetected });
      return { ...next, speakerOverrides: overrides };
    }),

  joinSpeaker: (from, to) =>
    set((state) => {
      if (sameSpeaker(from, to) || sameSpeaker(resolveJoined(to, state.speakerJoins), from)) return state;
      const joins = { ...state.speakerJoins, [joinKey(from)]: { from, to } };
      const next = recomputeAll(state.segments, { overrides: state.speakerOverrides, joins, joinedDetected: state.joinedDetected });
      return { speakerJoins: joins, ...next };
    }),

  undoJoin: (from) =>
    set((state) => {
      const key = joinKey(from);
      if (!(key in state.speakerJoins)) return state;
      const joins = { ...state.speakerJoins };
      delete joins[key];
      const next = recomputeAll(state.segments, { overrides: state.speakerOverrides, joins, joinedDetected: state.joinedDetected });
      return { speakerJoins: joins, ...next };
    }),

  freezeJoins: () =>
    set((state) => {
      const overrides = { ...state.speakerOverrides };
      for (const [id, found] of Object.entries(overrides)) {
        const to = resolveJoined(found.to, state.speakerJoins);
        if (!sameSpeaker(to, found.to)) overrides[id] = { ...found, to };
      }
      for (const s of state.segments) {
        const detected = state.joinedDetected[s.id];
        if (detected && !overrides[s.id]) overrides[s.id] = { to: speakerOf(s), detected };
      }
      return { speakerOverrides: overrides, speakerJoins: {}, joinedDetected: {} };
    }),
}));

// A picked line that leaves the transcript (cleared, dropped) leaves the selection too,
// whichever action removed it. Lines that merely arrive change nothing: ids are stable.
useTranscriptStore.subscribe((state, previous) => {
  if (state.segments === previous.segments || state.selectedSegmentIds.length === 0) return;
  const present = new Set<string>();
  for (const s of state.segments) if (s.is_final && !s.hidden) present.add(s.id);
  const kept = state.selectedSegmentIds.filter((id) => present.has(id));
  if (kept.length !== state.selectedSegmentIds.length) useTranscriptStore.setState({ selectedSegmentIds: kept });
});
