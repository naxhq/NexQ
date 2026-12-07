// AudioPlayer — Spotify-style sticky bottom bar audio player
// Uses an invisible <audio> element for playback (streamed through Tauri's
// asset protocol, so large recordings are range-requested, not loaded into JS;
// on Linux played from a Blob URL, see recordingSource) and delegates waveform
// visualization to WaveformCanvas.

import React, { memo, useRef, useEffect, useCallback, useState } from "react";
import { copyFile } from "@tauri-apps/plugin-fs";
import { recordingSource, RecordingTooLargeError, type RecordingSource } from "@/lib/recordingSource";
import { save } from "@tauri-apps/plugin-dialog";
import { useAudioPlayerStore } from "@/stores/audioPlayerStore";
import { WaveformCanvas } from "@/components/WaveformCanvas";
import { connectPlaybackGraph, downmixGain, type PlaybackGraph } from "@/lib/playbackGraph";
import type { WaveformData, MeetingBookmark, TopicSection, RecordingLayout } from "@/lib/types";
import { Tooltip } from "@/ui";
import { useT } from "@/i18n";

// ---------------------------------------------------------------------------
// Utility helpers
// ---------------------------------------------------------------------------

export function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface AudioPlayerProps {
  meetingId: string;
  meetingStartMs: number;
  recordingPath: string;
  recordingSize: number;
  recordingOffsetMs: number;
  durationMs: number;
  waveformData: WaveformData | null;
  /** How the file keeps You and Them; the player downmixes either way. */
  layout?: RecordingLayout;
  bookmarks?: MeetingBookmark[];
  topicSections?: TopicSection[];
}

// ---------------------------------------------------------------------------
// SVG icon helpers (inline, no external deps)
// ---------------------------------------------------------------------------

function PlayIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M3 2.5L11 7L3 11.5V2.5Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="2.5" y="2" width="3.5" height="10" rx="1" />
      <rect x="8" y="2" width="3.5" height="10" rx="1" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M6 1v7M3.5 5.5L6 8l2.5-2.5" />
      <path d="M1.5 10h9" />
    </svg>
  );
}

// React/store time updates are throttled; the waveform playhead reads the live
// time from a ref every animation frame instead.
const TIME_PUSH_INTERVAL_MS = 100;

// Stable defaults so omitted props don't create a new array every render.
const NO_BOOKMARKS: MeetingBookmark[] = [];
const NO_TOPIC_SECTIONS: TopicSection[] = [];

// ---------------------------------------------------------------------------
// AudioPlayer component
// ---------------------------------------------------------------------------

function AudioPlayerImpl({
  meetingStartMs,
  recordingPath,
  recordingSize,
  recordingOffsetMs,
  durationMs,
  waveformData,
  layout,
  bookmarks = NO_BOOKMARKS,
  topicSections = NO_TOPIC_SECTIONS,
}: AudioPlayerProps) {
  const t = useT("app");
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  /** Why the recording can't be played (shown in the player instead of the waveform), or null. */
  const [loadError, setLoadError] = useState<{ kind: "failed" } | { kind: "tooLarge"; bytes: number } | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const graphRef = useRef<PlaybackGraph | null>(null);

  const isPlaying = useAudioPlayerStore((s) => s.isPlaying);
  const currentTimeMs = useAudioPlayerStore((s) => s.currentTimeMs);
  const playbackSpeed = useAudioPlayerStore((s) => s.playbackSpeed);
  const volume = useAudioPlayerStore((s) => s.volume);
  const toggle = useAudioPlayerStore((s) => s.toggle);
  const seekToTime = useAudioPlayerStore((s) => s.seekToTime);
  const cycleSpeed = useAudioPlayerStore((s) => s.cycleSpeed);
  const setVolume = useAudioPlayerStore((s) => s.setVolume);
  const setAudioElement = useAudioPlayerStore((s) => s.setAudioElement);
  const setSyncContext = useAudioPlayerStore((s) => s.setSyncContext);
  const setDuration = useAudioPlayerStore((s) => s.setDuration);
  const updateCurrentTime = useAudioPlayerStore((s) => s.updateCurrentTime);
  const setIsPlaying = useAudioPlayerStore((s) => s.setIsPlaying);

  // Live playback time (ms), written every animation frame while playing.
  const liveTimeRef = useRef(0);

  const setGainNode = useAudioPlayerStore((s) => s.setGainNode);

  // -------------------------------------------------------------------------
  // Mount: wire up audio element + Web Audio API for volume amplification
  // -------------------------------------------------------------------------

  // Set up Web Audio API GainNode (once per audio element lifetime)
  const ensureGainNode = useCallback((audio: HTMLAudioElement) => {
    if (sourceNodeRef.current && graphRef.current) {
      // Already connected (the same element now plays another recording):
      // keep the graph, bring the downmix gain and the volume node up to date.
      graphRef.current.downmix.gain.value = downmixGain(layout);
      graphRef.current.volume.gain.value = useAudioPlayerStore.getState().volume;
      setGainNode(graphRef.current.volume);
      return;
    }
    if (sourceNodeRef.current) return; // connected but without a graph (setup failed)

    try {
      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaElementSource(audio);
      sourceNodeRef.current = source;

      // source -> mono downmix -> volume -> speakers. A split recording has
      // You and Them on separate channels; the downmix plays both.
      const graph = connectPlaybackGraph(ctx, source, useAudioPlayerStore.getState().volume, layout);
      graphRef.current = graph;
      setGainNode(graph.volume);

      // Keep audio.volume at 1.0 — GainNode handles all volume control
      audio.volume = 1.0;
    } catch (err) {
      console.warn("Web Audio API setup failed, falling back to audio.volume:", err);
    }
  }, [setGainNode, layout]);

  // A recording with another layout (split <-> mixed) needs another downmix gain.
  useEffect(() => {
    if (graphRef.current) graphRef.current.downmix.gain.value = downmixGain(layout);
  }, [layout]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    setAudioElement(audio);
    setSyncContext(meetingStartMs, recordingOffsetMs);
    setDuration(durationMs);

    // isPlaying follows the element's own events, never the play() call.
    const syncTime = () => {
      liveTimeRef.current = audio.currentTime * 1000;
      updateCurrentTime(liveTimeRef.current);
    };
    const handlePlaying = () => setIsPlaying(true);
    const handlePause = () => {
      setIsPlaying(false);
      syncTime(); // final exact position for the throttled store value
    };
    const handleEnded = () => {
      setIsPlaying(false);
      syncTime();
    };
    const handleSeeked = () => syncTime();
    const handleError = () => {
      // A MediaError serialises as {}: log what it says.
      const e = audio.error;
      console.error(`Failed to load audio file: code ${e?.code ?? "?"}${e?.message ? ` (${e.message})` : ""}`);
      setLoadError({ kind: "failed" });
    };

    // Resume AudioContext on play (browser requires user gesture)
    const handlePlay = () => {
      if (audioCtxRef.current?.state === "suspended") {
        audioCtxRef.current.resume();
      }
    };

    audio.addEventListener("playing", handlePlaying);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("seeked", handleSeeked);
    audio.addEventListener("error", handleError);
    audio.addEventListener("play", handlePlay);

    // Stream via the asset protocol (range requests). The asset response sends
    // CORS headers for the window origin; crossOrigin must be set BEFORE src so
    // the Web Audio GainNode below isn't silenced by a tainted media element.
    liveTimeRef.current = 0;
    updateCurrentTime(0);
    setLoadError(null);
    audio.crossOrigin = "anonymous";
    audio.preload = "metadata";
    let cancelled = false;
    let release = () => {};
    const apply = (source: RecordingSource) => {
      if (cancelled) {
        source.release();
        return;
      }
      release = source.release;
      audio.preload = source.preload;
      audio.src = source.url;
      // Connect GainNode after src is set
      ensureGainNode(audio);
    };
    const source = recordingSource(recordingPath, undefined, undefined, recordingSize > 0 ? recordingSize : undefined);
    if (source instanceof Promise) {
      // Linux: the file is read first (see recordingSource).
      source.then(apply).catch((err) => {
        if (cancelled) return;
        console.error(`Failed to load audio file: ${err instanceof Error ? err.message : String(err)}`);
        setLoadError(err instanceof RecordingTooLargeError ? { kind: "tooLarge", bytes: err.bytes } : { kind: "failed" });
      });
    } else {
      apply(source);
    }

    return () => {
      cancelled = true;
      audio.removeEventListener("playing", handlePlaying);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("seeked", handleSeeked);
      audio.removeEventListener("error", handleError);
      audio.removeEventListener("play", handlePlay);
      audio.pause();
      audio.removeAttribute("src");
      audio.load(); // abort any in-flight range requests
      release();
      setIsPlaying(false);
      setAudioElement(null);
      setGainNode(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordingPath, t]);

  // Sync context updates (meetingStartMs, recordingOffsetMs, durationMs)
  useEffect(() => {
    setSyncContext(meetingStartMs, recordingOffsetMs);
  }, [meetingStartMs, recordingOffsetMs, setSyncContext]);

  useEffect(() => {
    setDuration(durationMs);
  }, [durationMs, setDuration]);

  // -------------------------------------------------------------------------
  // RAF loop for smooth time tracking while playing
  // -------------------------------------------------------------------------

  useEffect(() => {
    if (!isPlaying) return;
    const audio = audioRef.current;
    if (!audio) return;

    let raf = 0;
    let lastPush = 0;
    const tick = (now: number) => {
      const ms = audio.currentTime * 1000;
      liveTimeRef.current = ms;
      if (now - lastPush >= TIME_PUSH_INTERVAL_MS) {
        lastPush = now;
        updateCurrentTime(ms);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, updateCurrentTime]);

  // -------------------------------------------------------------------------
  // Download handler
  // -------------------------------------------------------------------------

  const handleDownload = useCallback(async () => {
    try {
      const ext = recordingPath.endsWith(".ogg") ? "ogg" : "wav";
      const savePath = await save({
        defaultPath: `meeting-recording.${ext}`,
        filters: [{ name: t("audioPlayer.fileFilter"), extensions: [ext] }],
      });
      if (savePath) {
        await copyFile(recordingPath, savePath);
      }
    } catch (err) {
      console.error("Download failed:", err);
    }
  }, [recordingPath, t]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  const effectiveDuration = durationMs > 0 ? durationMs : 1;

  return (
    <div className="border-t border-border/10 bg-card/95 backdrop-blur-xl px-5 py-2.5 flex items-center gap-3 select-none">
      {/* Hidden audio element */}
      <audio ref={audioRef} preload="metadata" className="hidden" />

      {/* Play / Pause button */}
      <Tooltip content={isPlaying ? t("audioPlayer.help.pause") : t("audioPlayer.help.play")}>
        <button
          onClick={toggle}
          className="flex-shrink-0 w-[30px] h-[30px] rounded-full flex items-center justify-center
            text-muted-foreground hover:text-foreground hover:bg-primary/15 active:bg-primary/25
            transition-colors duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          aria-label={isPlaying ? t("audioPlayer.pause") : t("audioPlayer.play")}
        >
          {isPlaying ? <PauseIcon /> : <PlayIcon />}
        </button>
      </Tooltip>

      {/* Current time */}
      <span className="flex-shrink-0 text-[10px] font-semibold tabular-nums text-muted-foreground w-[36px] text-right">
        {formatTime(currentTimeMs)}
      </span>

      {/* Waveform — takes up all remaining space */}
      <div className="flex-1 h-[36px] min-w-0">
        {loadError ? (
          <div role="alert" className="w-full h-full flex items-center text-[11px] leading-tight text-destructive">
            {loadError.kind === "tooLarge"
              ? t("audioPlayer.tooLarge", { size: formatFileSize(loadError.bytes) })
              : t("audioPlayer.cantLoad")}
          </div>
        ) : waveformData ? (
          <WaveformCanvas
            waveformData={waveformData}
            currentTimeMs={currentTimeMs}
            liveTimeRef={liveTimeRef}
            isPlaying={isPlaying}
            durationMs={effectiveDuration}
            meetingStartMs={meetingStartMs}
            recordingOffsetMs={recordingOffsetMs}
            bookmarks={bookmarks}
            topicSections={topicSections}
            onSeek={seekToTime}
            className="w-full h-full"
          />
        ) : (
          /* Placeholder track bar when no waveform data yet */
          <div className="w-full h-full flex items-center">
            <div className="w-full h-[3px] rounded-full bg-foreground/10" />
          </div>
        )}
      </div>

      {/* Total duration */}
      <span className="flex-shrink-0 text-[10px] font-semibold tabular-nums text-muted-foreground w-[36px]">
        {formatTime(durationMs)}
      </span>

      {/* Volume control */}
      <div className="flex-shrink-0 flex items-center gap-1.5 group">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" className="text-muted-foreground/50">
          <path d="M2 4.5h1.5L6 2.5v7L3.5 7.5H2a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5z" />
          {volume > 0 && <path d="M7.5 3.5a3.5 3.5 0 0 1 0 5" fill="none" stroke="currentColor" strokeWidth="1" />}
          {volume > 1 && <path d="M9 2a5 5 0 0 1 0 8" fill="none" stroke="currentColor" strokeWidth="1" />}
        </svg>
        <Tooltip content={t("audioPlayer.volumeValue", { percent: Math.round(volume * 100) })}>
          <input
            type="range"
            min="0"
            max="200"
            value={Math.round(volume * 100)}
            onChange={(e) => setVolume(Number(e.target.value) / 100)}
            className="w-16 h-1 accent-primary cursor-pointer opacity-60 hover:opacity-100 transition-opacity"
            aria-label={t("audioPlayer.volume")}
          />
        </Tooltip>
        <span className="text-[8px] text-muted-foreground/40 tabular-nums w-[26px]">
          {Math.round(volume * 100)}%
        </span>
      </div>

      {/* Speed pill */}
      <Tooltip content={t("audioPlayer.help.speed")}>
        <button
          onClick={() => cycleSpeed("up")}
          className="flex-shrink-0 text-[10px] font-semibold
            bg-foreground/10 hover:bg-foreground/15 active:bg-foreground/20
            px-1.5 py-0.5 rounded transition-colors duration-150
            text-muted-foreground hover:text-foreground
            focus:outline-none focus-visible:ring-1 focus-visible:ring-white/20"
          aria-label={t("audioPlayer.cycleSpeed")}
        >
          {playbackSpeed}x
        </button>
      </Tooltip>

      {/* Download button */}
      <Tooltip content={t("audioPlayer.help.download")}>
        <button
          onClick={handleDownload}
          className="flex-shrink-0 flex items-center justify-center w-6 h-6 rounded
            text-muted-foreground hover:text-foreground
            hover:bg-foreground/10 active:bg-foreground/15
            transition-colors duration-150
            focus:outline-none focus-visible:ring-1 focus-visible:ring-white/20"
          aria-label={t("audioPlayer.download")}
        >
          <DownloadIcon />
        </button>
      </Tooltip>

      {/* File size */}
      <span className="flex-shrink-0 text-[9px] text-muted-foreground/30 tabular-nums">
        {formatFileSize(recordingSize)}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AudioPlayerSkeleton — shown while post-meeting Opus conversion is in progress
// ---------------------------------------------------------------------------

// Memoised: the meeting-details container re-renders on unrelated state
// (translations, tabs); the player only depends on its own props + store.
export const AudioPlayer = memo(AudioPlayerImpl);

export function AudioPlayerSkeleton() {
  const t = useT("app");
  return (
    <div className="border-t border-border/10 bg-card/95 backdrop-blur-xl px-5 py-2.5 flex items-center gap-3 select-none">
      {/* Play button placeholder */}
      <div className="flex-shrink-0 w-[30px] h-[30px] rounded-full bg-foreground/10 animate-pulse" />

      {/* Time placeholder */}
      <div className="flex-shrink-0 w-[36px] h-[10px] rounded bg-foreground/10 animate-pulse" />

      {/* Waveform track placeholder */}
      <div className="flex-1 h-[36px] min-w-0 flex items-center">
        <div className="w-full h-[3px] rounded-full bg-foreground/10 animate-pulse" />
      </div>

      {/* Duration placeholder */}
      <div className="flex-shrink-0 w-[36px] h-[10px] rounded bg-foreground/10 animate-pulse" />

      {/* Processing label */}
      <span className="flex-shrink-0 text-[10px] text-muted-foreground/40 animate-pulse">
        {t("audioPlayer.processing")}
      </span>
    </div>
  );
}

export default AudioPlayer;
