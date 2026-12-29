// Sub-PRD 4: Subscribe to transcript_update + transcript_final events
// Connects the Tauri IPC event stream to the Zustand transcript store.
// Also processes speaker_id through speakerStore for enrichment and stats.

import { useEffect } from "react";
import { useMeetingStore } from "../stores/meetingStore";
import { getLiveMeetingId } from "../lib/ipc";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { onTranscriptUpdate, onTranscriptFinal, onLineSpeakerChanged } from "../lib/events";
import { applyLineSpeakerEvent, syncJoinMark, tellJoinedFinal } from "../lib/lineSpeaker";
import { shownSpeakerFor, useTranscriptStore } from "../stores/transcriptStore";
import { useSpeakerStore } from "../stores/speakerStore";
import { useConfigStore } from "../stores/configStore";
import { countedWords } from "../lib/countedWords";
import { chooseSpeakerMethod, methodNamesSpeakers } from "../lib/speakerMethod";
import type { TranscriptSegment, TranscriptUpdateEvent } from "../lib/types";

const STALE_INTERIM_CHECK_MS = 2_000;

// Dev log helper — imported lazily to avoid circular deps
function devLog(msg: string) {
  import("../stores/devLogStore").then(({ useDevLogStore }) => {
    useDevLogStore.getState().addEntry("info", "speaker", msg);
  }).catch(() => {});
}

/**
 * Process a transcript segment through the speaker store:
 * - Resolve speaker_id from segment metadata (mode-aware)
 * - In in-person mode, discard mic-only "User" segments (room captures everything)
 * - Auto-create speaker if not already tracked
 * - Update speaker stats on final segments
 * - Return enriched segment with speaker_id set, or null to discard
 */
export function processSpeaker(
  segment: TranscriptSegment,
  isInPerson: boolean = useMeetingStore.getState().audioMode === "in_person"
): TranscriptSegment | null {
  const speakerStore = useSpeakerStore.getState();

  // In in-person mode, discard "User" segments — the room mic captures everyone,
  // so mic/Web Speech transcription is redundant and confusing.
  if (isInPerson && segment.speaker === "User") {
    return null;
  }

  // `speakerId` is who the pipeline says the line is (it goes into the segment, together with the
  // detected `speaker_tag`: the store reads that pair as `detected`). `countedId` is who the line counts
  // for in the stats: the person it was given to by hand, if any.
  let speakerId: string;
  let countedId: string | null = null;

  if (!isInPerson) {
    // Online: the parties are fixed You / Them. A diarized remote line keeps
    // "them" (stats, filters, question detection) and is told apart by its
    // speaker_tag, tracked as the remote speaker `them:<tag>`; the raw
    // diarized speaker_id ("speaker_0") is not used here.
    speakerId = segment.speaker === "User" ? "you" : "them";
    if (speakerId === "them" && segment.speaker_tag) {
      speakerStore.ensureRemoteSpeaker(segment.speaker_tag);
    }
  } else if (segment.speaker_id) {
    // Diarized segment from Deepgram — use the speaker_id directly. A line given to another
    // person by hand, or one joined into another person, keeps counting under that person as it grows
    // (and later lines of a joined person count for the person they were joined into).
    speakerId = segment.speaker_id;
    const detected = segment.speaker_tag === undefined ? { speaker_id: speakerId } : { speaker_id: speakerId, speaker_tag: segment.speaker_tag };
    const shown = shownSpeakerFor(segment.id, detected).speaker_id;
    countedId = shown === speakerId ? null : shown;
  } else {
    // In-person mode interim without diarization data
    const config = useConfigStore.getState();
    const method = chooseSpeakerMethod({
      enabled: config.speakers.enabled,
      localOnly: config.speakers.localOnly,
      provider: config.meetingAudioConfig?.them?.stt_provider ?? config.sttProvider,
      deepgramModel: config.deepgramConfig.model,
      modelReady: config.speakerModelReady,
    });
    if (methodNamesSpeakers(method)) {
      // Pending: diarization will resolve speaker on the final result
      speakerId = "__pending";
    } else {
      // No diarization: everything is "room"
      speakerId = "room";
    }
  }

  // Debug: log speaker assignment for final segments
  if (segment.is_final) {
    devLog(
      `[speaker] "${segment.text.slice(0, 40)}" | raw_speaker=${segment.speaker ?? "?"} raw_speaker_id=${segment.speaker_id ?? "none"} mode=${isInPerson ? "in_person" : "online"} → speakerId=${speakerId}`
    );
  }

  // Skip registration and stats for pending segments
  if (speakerId !== "__pending") {
    // A speaker that was joined into another person is hidden while the join holds it, and shows again when it
    // does not (a new line of it after the numbering restarted).
    syncJoinMark(isInPerson ? speakerId : segment.speaker_tag && speakerId === "them" ? `them:${segment.speaker_tag}` : speakerId);
    const statsId = countedId ?? speakerId;
    if (!speakerStore.getSpeaker(statsId)) {
      speakerStore.addSpeaker(statsId);
    }
    if (segment.is_final) {
      // A line that grows is re-sent as a final under the same id: count
      // only its new words, and the line once.
      const wordCount = segment.text.split(/\s+/).filter(Boolean).length;
      const counted = countedWords.get(segment.id);
      countedWords.set(segment.id, wordCount);
      if (counted === undefined) {
        speakerStore.updateStats(statsId, wordCount, 0);
      } else if (wordCount > counted) {
        speakerStore.updateStats(statsId, wordCount - counted, 0, false);
      }
    }
  }

  return { ...segment, speaker_id: speakerId };
}

/**
 * Hook that subscribes to transcript IPC events and routes them
 * to the transcript store.
 *
 * - "transcript_update" events (interim results) -> updateInterimSegment
 * - "transcript_final" events (final results) -> appendSegment
 *
 * All segments are processed through the speaker store for enrichment.
 * In in-person mode, "User" segments from mic are discarded.
 */
export function useTranscript() {
  useEffect(() => {
    const timer = setInterval(
      () => useTranscriptStore.getState().dropStaleInterim(),
      STALE_INTERIM_CHECK_MS
    );
    return () => clearInterval(timer);
  }, []);

  // A line given to another person in the other window.
  useEffect(() => {
    let off: UnlistenFn | null = null;
    let mounted = true;
    onLineSpeakerChanged(applyLineSpeakerEvent)
      .then((un) => {
        if (mounted) off = un;
        else un();
      })
      .catch(() => {});
    return () => {
      mounted = false;
      off?.();
    };
  }, []);


  useEffect(() => {
    let mounted = true;
    // Only the transcript consumer stages early frames. Replay passes
    // through the very same owner and capture-generation checks. This
    // prevents old speech signals from triggering tools on a later mount.
    const inbox = new Map<string, Array<() => void>>();
    const stage = (owner: string, deliver: () => void) => {
      if (!mounted) return;
      const waiting = inbox.get(owner);
      if (waiting) {
        waiting.push(deliver);
        return;
      }
      const frames = [deliver];
      inbox.set(owner, frames);
      // Devices can start before either window knows the meeting. Keep only
      // a real opening owner, never anonymous or retired generations.
      void getLiveMeetingId().catch(() => null).then(live => {
        if (live !== owner && inbox.get(owner) === frames) inbox.delete(owner);
      });
    };
    const unsubscribe = useMeetingStore.subscribe((state, previous) => {
      const id = state.activeMeeting?.id;
      if (previous.activeMeeting?.id === id) return;
      if (previous.activeMeeting) inbox.delete(previous.activeMeeting.id);
      if (!id) return;
      const frames = inbox.get(id);
      inbox.delete(id);
      frames?.forEach(deliver => deliver());
    });
    const accept = ({ segment }: TranscriptUpdateEvent) => {
      if (!mounted) return;
      const transcript = useTranscriptStore.getState();
      if (!segment.is_final && segment.text === "") {
        transcript.clearInterimSegment(segment.id);
        return;
      }
      const enriched = processSpeaker(segment);
      if (!enriched) return;
      transcript.updateInterimSegment(enriched);
      if (segment.is_final) tellJoinedFinal(enriched.id);
    };
    const subscriptions = [onTranscriptUpdate(accept, stage), onTranscriptFinal(accept, stage)];
    return () => {
      mounted = false;
      unsubscribe();
      inbox.clear();
      subscriptions.forEach(p => p.then(stop => stop()).catch(() => {}));
    };
  }, []);
}
