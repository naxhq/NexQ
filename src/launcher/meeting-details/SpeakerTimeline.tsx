import { useMemo, useState, useRef, useCallback } from "react";
import type { TranscriptSegment, SpeakerIdentity } from "../../lib/types";
import { formatTimestamp } from "../../lib/utils";
import { meetingBase, relMs } from "../../lib/time";
import { effectiveText } from "../../lib/transcriptText";
import { useAudioPlayerStore } from "../../stores/audioPlayerStore";
import { useT } from "../../i18n";
import { speakerDisplayName } from "../../lib/displayNames";
import { effectiveSpeakerKey } from "../../lib/speakerLabels";
import { TooltipBubble, type Anchor } from "../../ui";
import { TruncatedText } from "../../ui/TruncatedText";

interface SpeakerTimelineProps {
  segments: TranscriptSegment[];
  speakers: SpeakerIdentity[];
  meetingStartMs: number;
  meetingDurationMs: number;
  onSegmentClick?: (segmentIndex: number) => void;
}

const FALLBACK_COLORS = [
  "#4a6cf7", // blue
  "#a855f7", // purple
  "#22c55e", // green
  "#f59e0b", // amber
  "#ef4444", // red
  "#06b6d4", // cyan
  "#f97316", // orange
  "#ec4899", // pink
];

interface SegmentBlock {
  segmentIndex: number;
  leftPct: number;
  widthPct: number;
  text: string;
  timestampMs: number;
}

export function SpeakerTimeline({
  segments,
  speakers,
  meetingStartMs,
  meetingDurationMs,
  onSegmentClick,
}: SpeakerTimelineProps) {
  const t = useT("meeting");
  const isPlaying = useAudioPlayerStore((s) => s.isPlaying);
  const seekToTimestamp = useAudioPlayerStore((s) => s.seekToTimestamp);
  const [tooltip, setTooltip] = useState<{
    anchor: Anchor;
    timestamp: string;
    text: string;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Build speaker_id -> segment blocks map (normalised keys, merged adjacent blocks)
  const speakerSegments = useMemo(() => {
    if (meetingDurationMs <= 0) return new Map<string, SegmentBlock[]>();

    const map = new Map<string, SegmentBlock[]>();
    const base = meetingBase(meetingStartMs, segments.map((s) => s.timestamp_ms));

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.hidden) continue; // a removed line has no place on the timeline
      // The same key the speaker rows use: "you", "them", a diarized id, or a tagged voice ("them:S2")
      const key = effectiveSpeakerKey(seg);

      if (!map.has(key)) map.set(key, []);

      const leftPct = (relMs(seg.timestamp_ms, base) / meetingDurationMs) * 100;
      const wordCount = effectiveText(seg).split(/\s+/).filter(Boolean).length;
      const estimatedMs = wordCount * 200;
      const widthPct = Math.max(
        0.5,
        (estimatedMs / meetingDurationMs) * 100
      );

      const blocks = map.get(key)!;
      const last = blocks.length > 0 ? blocks[blocks.length - 1] : null;

      // Merge with previous block if gap < 1% of timeline (reduces visual noise)
      if (last && leftPct - (last.leftPct + last.widthPct) < 1) {
        last.widthPct = Math.max(last.widthPct, leftPct + widthPct - last.leftPct);
      } else {
        blocks.push({
          segmentIndex: i,
          leftPct: Math.max(0, Math.min(leftPct, 100)),
          widthPct: Math.min(widthPct, 100 - Math.max(0, leftPct)),
          text: effectiveText(seg),
          timestampMs: seg.timestamp_ms,
        });
      }
    }

    return map;
  }, [segments, meetingStartMs, meetingDurationMs]);

  // Filter speakers to only those with segments
  const activeSpeakers = useMemo(
    () =>
      speakers.filter((s) => {
        const blocks = speakerSegments.get(s.id);
        return blocks && blocks.length > 0;
      }),
    [speakers, speakerSegments]
  );

  // Time axis markers every 10 minutes
  const timeMarkers = useMemo(() => {
    if (meetingDurationMs <= 0) return [];
    const markers: { pct: number; label: string }[] = [];
    const intervalMs = 10 * 60 * 1000; // 10 minutes
    let t = intervalMs;
    while (t < meetingDurationMs) {
      markers.push({
        pct: (t / meetingDurationMs) * 100,
        label: formatTimestamp(t),
      });
      t += intervalMs;
    }
    return markers;
  }, [meetingDurationMs]);

  const base = useMemo(
    () => meetingBase(meetingStartMs, segments.map((s) => s.timestamp_ms)),
    [segments, meetingStartMs],
  );

  const handleBlockHover = useCallback(
    (e: React.MouseEvent, block: SegmentBlock) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const elapsedMs = relMs(block.timestampMs, base);
      const preview =
        block.text.length > 50 ? block.text.slice(0, 50) + "..." : block.text;
      setTooltip({
        anchor: { left: e.clientX, right: e.clientX, width: 0, top: rect.top, bottom: rect.bottom, height: rect.height },
        timestamp: formatTimestamp(elapsedMs),
        text: preview,
      });
    },
    [base]
  );

  const handleBlockLeave = useCallback(() => {
    setTooltip(null);
  }, []);

  const handleBlockClick = useCallback(
    (segmentIndex: number, timestampMs: number) => {
      onSegmentClick?.(segmentIndex);
      if (isPlaying) seekToTimestamp(timestampMs);
    },
    [onSegmentClick, isPlaying, seekToTimestamp]
  );

  if (activeSpeakers.length === 0 || meetingDurationMs <= 0) return null;

  return (
    <div ref={containerRef} className="relative border-b border-border/10 px-3 pb-2 pt-1.5">
      {/* The shared hover bubble, above the block under the pointer */}
      {tooltip && (
        <TooltipBubble anchor={tooltip.anchor}>
          <span className="font-semibold tabular-nums text-foreground">{tooltip.timestamp}</span>
          <span className="ml-1.5 text-muted-foreground">{tooltip.text}</span>
        </TooltipBubble>
      )}

      {/* Timeline rows */}
      <div className="space-y-0.5">
        {activeSpeakers.map((speaker, speakerIdx) => {
          const color =
            speaker.color || FALLBACK_COLORS[speakerIdx % FALLBACK_COLORS.length];
          const blocks = speakerSegments.get(speaker.id) ?? [];
          const shownName = speakerDisplayName(speaker.display_name, t, speaker.id);

          return (
            <div key={speaker.id} className="flex items-center gap-1.5">
              {/* Speaker name */}
              <TruncatedText text={shownName} className="w-[60px] shrink-0 text-[10px] font-medium text-muted-foreground/60 text-right" />

              {/* Timeline bar */}
              <div className="relative h-4 flex-1 overflow-hidden rounded-sm bg-secondary/15">
                {/* Time markers */}
                {timeMarkers.map((m, i) => (
                  <div
                    key={i}
                    className="absolute top-0 h-full w-px bg-border/10"
                    style={{ left: `${m.pct}%` }}
                  />
                ))}

                {/* Segment blocks */}
                {blocks.map((block) => (
                  <div
                    key={block.segmentIndex}
                    className="absolute top-0 h-full rounded-[1px] cursor-pointer transition-opacity hover:opacity-100"
                    style={{
                      left: `${block.leftPct}%`,
                      width: `${block.widthPct}%`,
                      backgroundColor: color,
                      opacity: 0.65,
                    }}
                    onMouseEnter={(e) => handleBlockHover(e, block)}
                    onMouseMove={(e) => handleBlockHover(e, block)}
                    onMouseLeave={handleBlockLeave}
                    onClick={() => handleBlockClick(block.segmentIndex, block.timestampMs)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Time axis labels */}
      {timeMarkers.length > 0 && (
        <div className="relative mt-0.5 ml-[66px]">
          {timeMarkers.map((m, i) => (
            <span
              key={i}
              className="absolute -translate-x-1/2 text-meta text-muted-foreground/25"
              style={{ left: `${m.pct}%` }}
            >
              {m.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
