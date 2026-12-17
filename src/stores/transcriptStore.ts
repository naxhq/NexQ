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

function speakerOf(segment: TranscriptSegment): LineSpeaker {
  const speaker_id = segment.speaker_id ?? (segment.speaker === "User" ? "you" : "them");
  return segment.speaker_tag === undefined ? { speaker_id } : { speaker_id, speaker_tag: segment.speaker_tag };
}

function sameSpeaker(a: LineSpeaker, b: LineSpeaker): boolean {
  return a.speaker_id === b.speaker_id && (a.speaker_tag ?? "") === (b.speaker_tag ?? "");
}

/** `segment` with `speaker` as its speaker id and tag (a line without a tag loses the key, it is not sent as undefined). */
function withSpeaker(segment: TranscriptSegment, speaker: LineSpeaker): TranscriptSegment {
  const { speaker_tag: _tag, ...rest } = segment;
  return { ...rest, speaker_id: speaker.speaker_id, ...(speaker.speaker_tag !== undefined ? { speaker_tag: speaker.speaker_tag } : {}) };
}

/** `segment` carrying the person it was given by hand (if any), and the overrides with the newly seen detected value. */
function withOverride(
  segment: TranscriptSegment,
  overrides: Record<string, LineSpeakerOverride>,
): { segment: TranscriptSegment; overrides: Record<string, LineSpeakerOverride> } {
  const found = overrides[segment.id];
  if (!found) return { segment, overrides };
  const detected = speakerOf(segment);
  return {
    segment: withSpeaker(segment, found.to),
    overrides: sameSpeaker(found.detected, detected) ? overrides : { ...overrides, [segment.id]: { ...found, detected } },
  };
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
  reassignSpeaker: (fromId: string, toId: string) => void;
  /** Give these lines (only these) to `to`. Giving a line back the person it was detected as removes the correction. */
  setLineSpeaker: (ids: string[], to: LineSpeaker) => void;
  /** Put the detected speaker back on these lines. */
  undoLineSpeaker: (ids: string[]) => void;
}

export const useTranscriptStore = create<TranscriptState>((set) => ({
  segments: [],
  searchQuery: "",
  autoScroll: true,
  selectedSegmentIds: [],
  speakerOverrides: {},
  speakerPopoverOpen: false,

  setSpeakerPopoverOpen: (open) => set({ speakerPopoverOpen: open }),

  appendSegment: (segment) =>
    set((state) => {
      const applied = withOverride(segment, state.speakerOverrides);
      return { segments: [...state.segments, applied.segment], speakerOverrides: applied.overrides };
    }),

  // Upsert by id: a final with an existing id (a line that grew) replaces it.
  // An interim extending a line that is already final only adds the interim
  // words as `pending_text`: the line keeps its final text for persistence
  // while the speaker keeps talking.
  updateInterimSegment: (segment) => {
    if (segment.is_final) interimUpdatedAt.delete(segment.id);
    else interimUpdatedAt.set(segment.id, Date.now());
    set((state) => {
      const existing = state.segments.findIndex(
        (s) => s.id === segment.id
      );
      if (existing >= 0) {
        const current = state.segments[existing];
        const updated = [...state.segments];
        const replaced = current.is_final && !segment.is_final ? null : withOverride(segment, state.speakerOverrides);
        updated[existing] = replaced ? replaced.segment : { ...current, pending_text: segment.text };
        return {
          speakerOverrides: replaced ? replaced.overrides : state.speakerOverrides,
          segments: updated,
          // A final can keep growing under the same ID. Do not silently add
          // those new words to a selection the user already made.
          selectedSegmentIds: segment.is_final && current.text !== segment.text
            ? state.selectedSegmentIds.filter((id) => id !== segment.id)
            : state.selectedSegmentIds,
        };
      }
      const applied = withOverride(segment, state.speakerOverrides);
      return { segments: [...state.segments, applied.segment], speakerOverrides: applied.overrides };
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
    set({ segments: [], selectedSegmentIds: [], speakerOverrides: {} });
  },
  setSearchQuery: (query) => set({ searchQuery: query }),
  setAutoScroll: (auto) => set({ autoScroll: auto }),
  setSelectedSegmentIds: (ids) => set((state) => {
    const finals = new Set(state.segments.filter((s) => s.is_final).map((s) => s.id));
    return { selectedSegmentIds: [...new Set(ids)].filter((id) => finals.has(id)) };
  }),
  clearSelection: () => set({ selectedSegmentIds: [] }),
  reassignSpeaker: (fromId, toId) =>
    set((state) => ({
      segments: state.segments.map((s) =>
        s.speaker_id === fromId ? { ...s, speaker_id: toId } : s
      ),
    })),

  setLineSpeaker: (ids, to) =>
    set((state) => {
      const overrides = { ...state.speakerOverrides };
      const wanted = new Set(ids);
      const segments = state.segments.map((s) => {
        if (!wanted.has(s.id)) return s;
        const detected = overrides[s.id]?.detected ?? speakerOf(s);
        if (sameSpeaker(detected, to)) {
          delete overrides[s.id];
          return withSpeaker(s, detected);
        }
        overrides[s.id] = { to, detected };
        return withSpeaker(s, to);
      });
      // A line that has not arrived yet gets its correction when it does.
      for (const id of ids) if (!state.segments.some((s) => s.id === id)) overrides[id] = { to, detected: to };
      return { segments, speakerOverrides: overrides };
    }),

  undoLineSpeaker: (ids) =>
    set((state) => {
      const found = ids.filter((id) => state.speakerOverrides[id]);
      if (found.length === 0) return state;
      const overrides = { ...state.speakerOverrides };
      const segments = state.segments.map((s) => {
        const ov = overrides[s.id];
        if (!ov || !ids.includes(s.id)) return s;
        delete overrides[s.id];
        return withSpeaker(s, ov.detected);
      });
      return { segments, speakerOverrides: overrides };
    }),
}));

// A picked line that leaves the transcript (cleared, dropped) leaves the selection too,
// whichever action removed it. Lines that merely arrive change nothing: ids are stable.
useTranscriptStore.subscribe((state, previous) => {
  if (state.segments === previous.segments || state.selectedSegmentIds.length === 0) return;
  const present = new Set<string>();
  for (const s of state.segments) if (s.is_final) present.add(s.id);
  const kept = state.selectedSegmentIds.filter((id) => present.has(id));
  if (kept.length !== state.selectedSegmentIds.length) useTranscriptStore.setState({ selectedSegmentIds: kept });
});
