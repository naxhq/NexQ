import { create } from "zustand";
import type { SpeakerIdentity, SpeakerStats, SpeakerSource, SpeakerPersonMatchedEvent } from "../lib/types";
import { getSpeakerColor, FIXED_SPEAKER_COLORS } from "../lib/speakerColors";
import { defaultRemoteSpeakerName, remoteSpeakerColor, remoteSpeakerId } from "../lib/speakerLabels";

interface SpeakerState {
  speakers: Record<string, SpeakerIdentity>;
  speakerOrder: string[];
  pendingNaming: string | null;

  // Initialization
  initForOnline: () => void;
  initForInPerson: (hasDiarization: boolean) => void;

  // Mutations
  addSpeaker: (speakerId: string) => void;
  /**
   * Track a person on the other side of an online call (diarization tag
   * "S1") as speaker `them:S1`, named "Speaker 1" until renamed. Kept out of
   * the speaker order: "Them" stays the stats/filter speaker.
   */
  ensureRemoteSpeaker: (tag: string) => void;
  renameSpeaker: (speakerId: string, newName: string) => void;
  /**
   * A person made by hand for single lines (not a voice anyone detected). Named as the user typed it, so no
   * match touches it, and the backend is not told (no voice of its own). A remote one (`them:X1`) is found by
   * `getRemoteSpeakers`, an in-person one by `getAllSpeakers`: both are saved with the meeting's speakers.
   * Already there: nothing changes.
   */
  addManualPerson: (person: { id: string; name: string; color: string; source: "remote_tag" | "diarization" }) => void;
  /** Move the words and lines counted for `fromId` to `toId` (a line given to another person). Never below zero. */
  moveStats: (fromId: string, toId: string, words: number, lines: number) => void;
  /**
   * Speaker memory (the backend) matched a live speaker with a person you named before. A match names the
   * speaker like a rename would, but is marked as a match (`live_match`), so it is saved as a match and never
   * as a name you typed. A speaker you named yourself is left alone.
   */
  applyMatch: (event: SpeakerPersonMatchedEvent) => void;
  /** "John?" accepted: the speaker is John. The backend links the person when the meeting is saved. */
  confirmSuggestion: (speakerId: string) => void;
  /** "John?" rejected: it is not offered again for this voice. */
  rejectSuggestion: (speakerId: string) => void;
  dismissNaming: () => void;
  /**
   * All lines of `fromId` moved to `intoId` (or taken back, with `null`). A speaker joined away is hidden from
   * the lists (`getAllSpeakers`, `getRemoteSpeakers`, the people a line can go to, the naming card, the count) and
   * not saved with the meeting, but kept with its name and colour so Undo brings it back. Nothing else changes.
   */
  setJoined: (fromId: string, intoId: string | null) => void;
  /** Add words / talk time; `newSegment` (default true) also counts a segment. */
  updateStats: (speakerId: string, wordCount: number, durationMs: number, newSegment?: boolean) => void;

  // Getters
  getSpeaker: (speakerId: string) => SpeakerIdentity | undefined;
  getSpeakerColor: (speakerId: string) => string;
  getSpeakerDisplayName: (speakerId: string) => string;
  getAllSpeakers: () => SpeakerIdentity[];
  /** People tracked by remote speaker tag (see `ensureRemoteSpeaker`). */
  getRemoteSpeakers: () => SpeakerIdentity[];

  // Reset
  reset: () => void;
}

function makeEmptyStats(): SpeakerStats {
  return {
    segment_count: 0,
    word_count: 0,
    talk_time_ms: 0,
    last_spoke_ms: 0,
  };
}

function makeSpeaker(
  id: string,
  displayName: string,
  source: SpeakerSource,
  color?: string
): SpeakerIdentity {
  return {
    id,
    display_name: displayName,
    source,
    color,
    stats: makeEmptyStats(),
  };
}

/** Tells the backend about something done to a live speaker. It only matters while a meeting runs with speaker memory on: a failure is not worth a message. */
function tellBackend(call: (ipc: typeof import("../lib/ipc")) => Promise<unknown>): void {
  import("../lib/ipc").then(call).catch(() => {});
}

/** Naming a speaker only matters to the backend when "Recognize people I've named" is on: with it off nothing is sent. */
function tellBackendIfRecognizing(call: (ipc: typeof import("../lib/ipc")) => Promise<unknown>): void {
  import("./configStore")
    .then(({ useConfigStore }) => {
      if (useConfigStore.getState().speakers?.recognizePeople) tellBackend(call);
    })
    .catch(() => {});
}

export const useSpeakerStore = create<SpeakerState>((set, get) => ({
  speakers: {},
  speakerOrder: [],
  pendingNaming: null,

  // The names are saved in English; the screens show them in the UI language (speakerDisplayName).
  initForOnline: () => {
    const you = makeSpeaker("you", "You", "fixed", FIXED_SPEAKER_COLORS.you);
    const them = makeSpeaker("them", "Them", "fixed", FIXED_SPEAKER_COLORS.them);
    set({
      speakers: { you, them },
      speakerOrder: ["you", "them"],
      pendingNaming: null,
    });
  },

  initForInPerson: (hasDiarization) => {
    if (hasDiarization) {
      // In-person with diarization: start empty, speakers added dynamically via speaker_detected events
      set({ speakers: {}, speakerOrder: [], pendingNaming: null });
    } else {
      // In-person without diarization: single "Room" label for all audio
      const room = makeSpeaker("room", "Room", "room", FIXED_SPEAKER_COLORS.room);
      set({ speakers: { room }, speakerOrder: ["room"], pendingNaming: null });
    }
  },

  addSpeaker: (speakerId) => {
    const state = get();
    // Don't add duplicates
    if (speakerId in state.speakers) return;

    const orderIndex = state.speakerOrder.length;
    const color = getSpeakerColor(speakerId, orderIndex);

    // Parse numeric part of speaker ID for a friendlier display name
    // Deepgram returns IDs like "0", "1", "2" or "speaker_0", etc.
    const numMatch = speakerId.match(/(\d+)/);
    const speakerNum = numMatch ? parseInt(numMatch[1], 10) + 1 : orderIndex + 1;
    const displayName = `Speaker ${speakerNum}`;

    const speaker = makeSpeaker(speakerId, displayName, "diarization", color);

    set((s) => ({
      speakers: { ...s.speakers, [speakerId]: speaker },
      speakerOrder: [...s.speakerOrder, speakerId],
      pendingNaming: speakerId,
    }));
  },

  ensureRemoteSpeaker: (tag) => {
    const id = remoteSpeakerId(tag);
    if (id in get().speakers) return;
    const speaker = makeSpeaker(id, defaultRemoteSpeakerName(tag), "remote_tag", remoteSpeakerColor(tag));
    set((s) => ({ speakers: { ...s.speakers, [id]: speaker } }));
  },

  renameSpeaker: (speakerId, newName) => {
    const exists = !!get().speakers[speakerId];
    set((s) => {
      const existing = s.speakers[speakerId];
      if (!existing) return s;
      return {
        speakers: {
          ...s.speakers,
          // Typing a name ends any match or suggestion: the name is the user's now.
          [speakerId]: {
            ...existing,
            display_name: newName,
            color: existing.live_match ? existing.live_match.placeholder_color ?? existing.color : existing.color,
            typed: true,
            live_match: undefined,
            live_suggestion: undefined,
          },
        },
        pendingNaming: s.pendingNaming === speakerId ? null : s.pendingNaming,
      };
    });
    if (exists) tellBackendIfRecognizing((ipc) => ipc.liveSpeakerNamed(speakerId, newName));
  },

  addManualPerson: ({ id, name, color, source }) => {
    if (id in get().speakers) return;
    const speaker: SpeakerIdentity = { ...makeSpeaker(id, name, source, color), typed: true };
    set((s) => ({
      speakers: { ...s.speakers, [id]: speaker },
      speakerOrder: source === "diarization" ? [...s.speakerOrder, id] : s.speakerOrder,
    }));
  },

  moveStats: (fromId, toId, words, lines) => {
    if (fromId === toId) return;
    set((s) => {
      const from = s.speakers[fromId];
      const to = s.speakers[toId];
      if (!from || !to) return s;
      return {
        speakers: {
          ...s.speakers,
          [fromId]: {
            ...from,
            stats: {
              ...from.stats,
              segment_count: Math.max(0, from.stats.segment_count - lines),
              word_count: Math.max(0, from.stats.word_count - words),
            },
          },
          [toId]: {
            ...to,
            stats: { ...to.stats, segment_count: to.stats.segment_count + lines, word_count: to.stats.word_count + words },
          },
        },
      };
    });
  },

  applyMatch: (event) => {
    const id = event.speaker_id;
    if (id.startsWith("them:")) get().ensureRemoteSpeaker(id.slice("them:".length));
    set((s) => {
      const existing = s.speakers[id];
      if (!existing || existing.typed || existing.live_match?.band === "confirmed") return s;
      const person = event.person;
      if (event.band === "high" && person) {
        const base = existing.live_match
          ? { placeholder: existing.live_match.placeholder, placeholder_color: existing.live_match.placeholder_color }
          : { placeholder: existing.display_name, placeholder_color: existing.color };
        return {
          speakers: {
            ...s.speakers,
            [id]: { ...existing, display_name: person.name, color: person.color, live_match: { ...person, band: "high", ...base }, live_suggestion: undefined },
          },
          // A name that arrived by itself answers the "who is this?" card.
          pendingNaming: s.pendingNaming === id ? null : s.pendingNaming,
        };
      }
      if (event.band === "mid" && person) {
        if (existing.live_match) return s; // a name is never replaced by a question
        return { speakers: { ...s.speakers, [id]: { ...existing, live_suggestion: person } } };
      }
      // The offer ended. A name that is shown stays.
      if (!existing.live_suggestion) return s;
      return { speakers: { ...s.speakers, [id]: { ...existing, live_suggestion: undefined } } };
    });
  },

  confirmSuggestion: (speakerId) => {
    const suggestion = get().speakers[speakerId]?.live_suggestion;
    if (!suggestion) return;
    set((s) => {
      const existing = s.speakers[speakerId];
      if (!existing) return s;
      return {
        speakers: {
          ...s.speakers,
          [speakerId]: {
            ...existing,
            display_name: suggestion.name,
            color: suggestion.color,
            live_match: { ...suggestion, band: "confirmed", placeholder: existing.display_name, placeholder_color: existing.color },
            live_suggestion: undefined,
          },
        },
        pendingNaming: s.pendingNaming === speakerId ? null : s.pendingNaming,
      };
    });
    tellBackend((ipc) => ipc.liveSpeakerConfirm(speakerId, suggestion.id));
  },

  rejectSuggestion: (speakerId) => {
    const suggestion = get().speakers[speakerId]?.live_suggestion;
    if (!suggestion) return;
    set((s) => {
      const existing = s.speakers[speakerId];
      if (!existing) return s;
      return { speakers: { ...s.speakers, [speakerId]: { ...existing, live_suggestion: undefined } } };
    });
    tellBackend((ipc) => ipc.liveSpeakerReject(speakerId, suggestion.id));
  },

  dismissNaming: () => {
    set({ pendingNaming: null });
  },

  setJoined: (fromId, intoId) => {
    set((s) => {
      const existing = s.speakers[fromId];
      if (!existing || fromId === intoId) return s;
      if ((existing.joined_into ?? null) === intoId) return s;
      const { joined_into: _was, ...rest } = existing;
      return {
        speakers: { ...s.speakers, [fromId]: intoId ? { ...rest, joined_into: intoId } : rest },
        // A card asking about a speaker that is joined away has nothing left to ask.
        pendingNaming: intoId && s.pendingNaming === fromId ? null : s.pendingNaming,
      };
    });
  },

  updateStats: (speakerId, wordCount, durationMs, newSegment = true) => {
    set((s) => {
      const existing = s.speakers[speakerId];
      if (!existing) return s;
      const stats: SpeakerStats = {
        segment_count: existing.stats.segment_count + (newSegment ? 1 : 0),
        word_count: existing.stats.word_count + wordCount,
        talk_time_ms: existing.stats.talk_time_ms + durationMs,
        last_spoke_ms: Date.now(),
      };
      return {
        speakers: {
          ...s.speakers,
          [speakerId]: { ...existing, stats },
        },
      };
    });
  },

  getSpeaker: (speakerId) => {
    return get().speakers[speakerId];
  },

  getSpeakerColor: (speakerId) => {
    const state = get();
    const speaker = state.speakers[speakerId];
    if (speaker?.color) return speaker.color;
    const orderIndex = state.speakerOrder.indexOf(speakerId);
    return getSpeakerColor(speakerId, orderIndex >= 0 ? orderIndex : 0);
  },

  getSpeakerDisplayName: (speakerId) => {
    const speaker = get().speakers[speakerId];
    return speaker?.display_name ?? speakerId;
  },

  getAllSpeakers: () => {
    const { speakers, speakerOrder } = get();
    return speakerOrder
      .filter((id) => id in speakers && !speakers[id].joined_into)
      .map((id) => speakers[id]);
  },

  getRemoteSpeakers: () => {
    return Object.values(get().speakers).filter((s) => s.source === "remote_tag" && !s.joined_into);
  },

  reset: () => {
    set({ speakers: {}, speakerOrder: [], pendingNaming: null });
  },
}));
