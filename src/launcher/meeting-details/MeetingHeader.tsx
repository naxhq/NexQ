import { useState, useCallback, useRef, useEffect } from "react";
import type { Meeting } from "../../lib/types";
import type { MeetingStats } from "../../hooks/useMeetingStats";
import { renameMeeting, setMeetingKeep } from "../../lib/ipc";
import { useMeetingStore } from "../../stores/meetingStore";
import { showToast } from "../../stores/toastStore";
import { keepTooltip } from "../../lib/retentionConfig";
import { BubbleText, BubbleTitle, Tooltip, TruncatedText } from "../../ui";
import { setMeetingAiPrivate, useMeetingAiPrivate } from "../../lib/meetingPrivacy";
import i18n, { useT, useFormat } from "../../i18n";
import { formatRelativeTime, formatDurationLong } from "../../lib/utils";
import { MoveMeetingMenu } from "../../workspace/MoveMeetingMenu";
import { SuggestFromMeeting } from "../../memory/SuggestFromMeeting";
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
  Pin,
  Lock,
} from "lucide-react";

interface MeetingHeaderProps {
  meeting: Meeting;
  stats: MeetingStats;
  onBack: () => void;
  onTitleChanged: (title: string) => void;
}

export function MeetingHeader({
  meeting,
  stats,
  onBack,
  onTitleChanged,
}: MeetingHeaderProps) {
  const t = useT("meeting");
  const fmt = useFormat();
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(meeting.title);
  const [isSaving, setIsSaving] = useState(false);
  const [home, setHome] = useState(meeting.workspace_id ?? "general");
  useEffect(() => setHome(meeting.workspace_id ?? "general"), [meeting.workspace_id, meeting.id]);
  const [kept, setKept] = useState(meeting.keep_forever === true);
  useEffect(() => setKept(meeting.keep_forever === true), [meeting.keep_forever, meeting.id]);
  const aiPrivate = useMeetingAiPrivate(meeting);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeMeetingId = useMeetingStore((s) => s.activeMeeting?.id);
  // A meeting is kept out of AI after it ends: while it runs, the notes, the brief and Assist work on it.
  const waitsForEnd = meeting.id === activeMeetingId && !aiPrivate;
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

  const toggleKeep = useCallback(async () => {
    const next = !kept;
    setKept(next);
    try {
      await setMeetingKeep(meeting.id, next);
      await loadRecentMeetings();
    } catch (err) {
      console.error("[MeetingHeader] Couldn't change the pin:", err);
      setKept(!next);
      showToast(i18n.t(next ? "meeting:header.keepFailed" : "meeting:header.unpinFailed"), "error");
    }
  }, [kept, meeting.id, loadRecentMeetings]);

  const toggleAiPrivate = useCallback(async () => {
    if (savingPrivacy || waitsForEnd) return;
    setSavingPrivacy(true);
    try {
      await setMeetingAiPrivate(meeting.id, !aiPrivate);
    } catch (err) {
      console.error("[MeetingHeader] Couldn't change Keep out of AI:", err);
      showToast(i18n.t("meeting:header.aiPrivateFailed", { error: err instanceof Error ? err.message : String(err) }), "error");
    } finally {
      setSavingPrivacy(false);
    }
  }, [aiPrivate, meeting.id, savingPrivacy, waitsForEnd]);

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
    <div className="border-b border-border/20">
      {/* Row 1: Back + Title + Layout toggle */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 pt-3 pb-1.5">
        <Tooltip content={t("header.back")}>
          <button
            onClick={onBack}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
            aria-label={t("header.back")}
          >
            <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </Tooltip>

        <div className="group min-w-[12rem] flex-1">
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

        {/* Where it is filed, and what to remember from it */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
          <SuggestFromMeeting meetingId={meeting.id} workspaceId={home} aiPrivate={aiPrivate} />
          <Tooltip content={keepTooltip()}>
            <button
              type="button"
              onClick={() => void toggleKeep()}
              aria-pressed={kept}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ui-focus cursor-pointer ${
                kept ? "bg-primary/10 text-primary hover:bg-primary/15" : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              <Pin className="h-3.5 w-3.5" fill={kept ? "currentColor" : "none"} aria-hidden="true" />
              {kept ? t("header.kept") : t("header.keep")}
            </button>
          </Tooltip>
          <span className="inline-flex items-center">
            <Tooltip
              content={
                <>
                  <BubbleTitle>{t("header.aiPrivate")}</BubbleTitle>
                  <BubbleText>{t(waitsForEnd ? "header.aiPrivateLiveTip" : "header.aiPrivateHelp")}</BubbleText>
                </>
              }
            >
              <button
                type="button"
                role="switch"
                aria-checked={aiPrivate}
                aria-disabled={waitsForEnd || undefined}
                disabled={savingPrivacy}
                onClick={() => void toggleAiPrivate()}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ui-focus cursor-pointer disabled:opacity-60 ${waitsForEnd ? "opacity-60" : ""} ${
                  aiPrivate ? "bg-primary/10 text-primary hover:bg-primary/15" : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                {t("header.aiPrivate")}
              </button>
            </Tooltip>
          </span>
          <MoveMeetingMenu meetingId={meeting.id} currentWorkspaceId={home} variant="button" onMoved={setHome} />
        </div>
      </div>

      {/* Row 2: Stats bar */}
      <div className="flex items-center gap-3 px-5 pb-2.5 overflow-x-auto">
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
