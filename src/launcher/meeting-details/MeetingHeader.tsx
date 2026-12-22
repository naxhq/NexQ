import { useState, useCallback, useRef, useEffect } from "react";
import type { Meeting } from "../../lib/types";
import type { MeetingStats } from "../../hooks/useMeetingStats";
import { renameMeeting } from "../../lib/ipc";
import { useMeetingStore } from "../../stores/meetingStore";
import { Tooltip, TruncatedText } from "../../ui";
import { useT, useFormat } from "../../i18n";
import { formatRelativeTime, formatDurationLong } from "../../lib/utils";
import { MeetingActionBar, type MeetingAiActions } from "./MeetingActionBar";
import {
  ArrowLeft,
  Pencil,
  Check,
  X,
  Clock,
  AlignLeft,
  Zap,
  Mic,
  Volume2,
  Brain,
  Timer,
} from "lucide-react";

interface MeetingHeaderProps {
  meeting: Meeting;
  stats: MeetingStats;
  onBack: () => void;
  onTitleChanged: (title: string) => void;
  /** What the AI menu in the action row runs (and whether it is running). */
  ai?: MeetingAiActions;
}

export function MeetingHeader({
  meeting,
  stats,
  onBack,
  onTitleChanged,
  ai,
}: MeetingHeaderProps) {
  const t = useT("meeting");
  const fmt = useFormat();
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(meeting.title);
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeMeetingId = useMeetingStore((s) => s.activeMeeting?.id);
  const loadRecentMeetings = useMeetingStore((s) => s.loadRecentMeetings);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleStartEdit = useCallback(() => {
    setEditTitle(meeting.title);
    setIsEditing(true);
  }, [meeting.title]);

  const handleSaveEdit = useCallback(async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const trimmed = editTitle.trim();
      if (trimmed && trimmed !== meeting.title) {
        try {
          await renameMeeting(meeting.id, trimmed);
          onTitleChanged(trimmed);
          if (meeting.id === activeMeetingId) {
            const active = useMeetingStore.getState().activeMeeting;
            if (active) useMeetingStore.getState().setActiveMeeting({ ...active, title: trimmed });
          }
          await loadRecentMeetings();
        } catch (err) { console.error("[MeetingHeader] Rename failed:", err); }
      }
    } finally {
      setIsSaving(false);
      setIsEditing(false);
    }
  }, [editTitle, meeting.id, meeting.title, activeMeetingId, onTitleChanged, loadRecentMeetings, isSaving]);

  const handleCancelEdit = useCallback(() => {
    setEditTitle(meeting.title);
    setIsEditing(false);
  }, [meeting.title]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter") handleSaveEdit();
      else if (e.key === "Escape") handleCancelEdit();
    },
    [handleSaveEdit, handleCancelEdit]
  );

  const durationDisplay = meeting.duration_seconds
    ? formatDurationLong(meeting.duration_seconds * 1000)
    : t("header.inProgress");

  return (
    <div className="meeting-head border-b border-border/20">
      {/* Title on the left, actions on the right, stats on a line of their own under both: beside the title they
          would push the actions to another line as soon as the meeting list is open next to the reader. */}
      <div className="flex flex-wrap items-start gap-x-6 gap-y-1 px-5 pt-3 pb-2.5">
        <div className="min-w-0 flex-[1_1_12.5rem]">
          {/* Back + Title */}
          <div className="flex items-center gap-x-3 pb-1.5">
            <Tooltip content={t("header.back")}>
              <button
                onClick={onBack}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
                aria-label={t("header.back")}
              >
                <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </Tooltip>

            <div className="group min-w-[9rem] flex-1">
              {isEditing ? (
                <div className="flex items-center gap-2">
                  <input
                    ref={inputRef}
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onKeyDown={handleKeyDown}
                    onBlur={handleSaveEdit}
                    disabled={isSaving}
                    maxLength={200}
                    className="flex-1 rounded-lg border border-primary/30 bg-background px-3 py-1 text-sm font-semibold text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                  />
                  <Tooltip content={t("header.saveTitle")}>
                    <button onClick={handleSaveEdit} disabled={isSaving} className="rounded-md p-1.5 text-success hover:bg-success/10 disabled:opacity-50 cursor-pointer" aria-label={t("header.saveTitle")}>
                      <Check className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </Tooltip>
                  <Tooltip content={t("header.cancelEditing")}>
                    <button onClick={handleCancelEdit} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer" aria-label={t("header.cancelEditing")}>
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </Tooltip>
                </div>
              ) : (
                <div className="flex items-center gap-2 cursor-pointer" onClick={handleStartEdit}>
                  <TruncatedText as="h2" text={meeting.title} className="min-w-0 text-sm font-semibold text-foreground" />
                  <Pencil className="h-3.5 w-3.5 shrink-0 text-muted-foreground/30 opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
              )}
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground/50">
                <span>{formatRelativeTime(meeting.start_time)}</span>
                <span>&middot;</span>
                <span>{durationDisplay}</span>
                <span>&middot;</span>
                <span>{t("header.segments", { count: meeting.transcript.length })}</span>
              </div>
            </div>
          </div>
        </div>
        {/* The actions, in three groups */}
        <MeetingActionBar meeting={meeting} ai={ai} />

        {/* Stats */}
        <div className="flex basis-full flex-wrap items-center gap-2">
          <Stat icon={<Clock className="h-3.5 w-3.5" />} label={t("header.stats.duration")} value={stats.durationDisplay} />
          <Stat icon={<AlignLeft className="h-3.5 w-3.5" />} label={t("header.stats.words")} value={fmt.number(stats.wordCount)} />
          {stats.wordsPerMinute > 0 && (
            <Stat icon={<Zap className="h-3.5 w-3.5" />} label={t("header.stats.pace")} value={t("units.perMinute", { value: stats.wordsPerMinute })} />
          )}
          {stats.speakerBreakdown.map((s) => {
            const Icon = s.speaker === "User" || s.speaker === "Interviewer" ? Mic : Volume2;
            const label = s.speaker === "User" ? t("header.stats.you") : s.speaker === "Them" || s.speaker === "Interviewer" ? t("header.stats.them") : s.speaker;
            return <Stat key={s.speaker} icon={<Icon className={`h-3.5 w-3.5 ${s.color}`} />} label={label} value={`${s.percentage}%`} />;
          })}
          {stats.aiCount > 0 && (
            <Stat icon={<Brain className="h-3.5 w-3.5" />} label={t("header.stats.ai")} value={String(stats.aiCount)} />
          )}
          {stats.avgLatencyMs !== null && (
            <Stat icon={<Timer className="h-3.5 w-3.5" />} label={t("header.stats.latency")} value={t("units.ms", { ms: stats.avgLatencyMs })} />
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-1.5 rounded-lg bg-secondary/20 px-2.5 py-1">
      <span className="text-muted-foreground/50">{icon}</span>
      <div className="flex items-baseline gap-1">
        <span className="text-xs font-semibold tabular-nums text-foreground/80">{value}</span>
        <span className="text-meta text-muted-foreground/40">{label}</span>
      </div>
    </div>
  );
}
