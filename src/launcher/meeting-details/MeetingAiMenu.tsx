import { Bookmark, ChevronDown, ListTodo, Loader2, Settings, Sparkles, UserCheck } from "lucide-react";
import type { Meeting } from "../../lib/types";
import { Button, Menu, Tooltip, type MenuItemSpec } from "../../ui";
import { useT } from "../../i18n";
import { cn } from "../../lib/utils";
import { speakerMemoryWanted } from "../../lib/speakers";
import { openJobsOf, useJobStore } from "../../stores/jobStore";
import { useConfigStore } from "../../stores/configStore";
import { openPeopleSettings } from "../../settings/peopleSettings";
import { useSuggestFromMeeting } from "../../memory/SuggestFromMeeting";
import { KeyActionTip } from "../KeyActionTip";

export interface MeetingAiMenuProps {
  meeting: Meeting;
  /** The workspace the meeting is filed in ("general" when unknown). */
  home: string;
  /** The meeting is kept out of AI: memory suggestions ask first. */
  aiPrivate: boolean;
  /** The meeting is still being recorded: memory and people are worked out after it ends. */
  isLive?: boolean;
  onGenerateSummary?: () => void;
  onExtractActions?: () => void;
  onSuggestBookmarks?: () => void;
  /** Start "Recognize people". Left out where it can't run (the demo). */
  onRecognizePeople?: (meetingId: string) => void | Promise<void>;
  isSummaryGenerating?: boolean;
  isActionsExtracting?: boolean;
  isBookmarksSuggesting?: boolean;
}

/**
 * The one "AI" menu of a past meeting: what the AI writes from the transcript (summary, action items,
 * bookmarks), what it remembers (memory suggestions, the people recognized by voice) and which model
 * suggests memory. The trigger spins while any of them runs.
 */
export function MeetingAiMenu({
  meeting,
  home,
  aiPrivate,
  isLive = false,
  onGenerateSummary,
  onExtractActions,
  onSuggestBookmarks,
  onRecognizePeople,
  isSummaryGenerating,
  isActionsExtracting,
  isBookmarksSuggesting,
}: MeetingAiMenuProps) {
  const t = useT("meeting");
  const noTranscript = meeting.transcript.length === 0;
  const recognizeOn = useConfigStore((s) => speakerMemoryWanted(s.speakers));
  const jobs = useJobStore((s) => s.jobs);
  const recognizing = openJobsOf(jobs).some((j) => j.kind === "speakers" && j.meeting_id === meeting.id && j.recognize);
  const memory = useSuggestFromMeeting({
    meetingId: meeting.id,
    workspaceId: home,
    aiPrivate,
    blockedReason: isLive ? t("actionRow.suggestMemoryLive") : noTranscript ? t("actionRow.suggestMemoryNoTranscript") : null,
  });

  const fromTranscript: MenuItemSpec[] = [];
  if (onGenerateSummary) {
    fromTranscript.push({
      id: "summary",
      label: isSummaryGenerating ? t("tabs.menu.writingSummary") : meeting.summary ? t("tabs.menu.regenerateSummary") : t("tabs.menu.generateSummary"),
      help: t("tabs.menu.help.summary"),
      icon: Sparkles,
      tone: "ai",
      disabled: isSummaryGenerating || noTranscript,
      onSelect: onGenerateSummary,
    });
  }
  if (onExtractActions) {
    fromTranscript.push({
      id: "actions",
      label: isActionsExtracting ? t("tabs.menu.findingActions") : t("tabs.menu.extractActions"),
      help: t("tabs.menu.help.actions"),
      icon: ListTodo,
      tone: "ai",
      disabled: isActionsExtracting || noTranscript,
      onSelect: onExtractActions,
    });
  }
  if (onSuggestBookmarks) {
    fromTranscript.push({
      id: "bookmarks",
      label: isBookmarksSuggesting ? t("tabs.menu.findingBookmarks") : t("tabs.menu.suggestBookmarks"),
      help: t("tabs.menu.help.bookmarks"),
      icon: Bookmark,
      tone: "ai",
      disabled: isBookmarksSuggesting || noTranscript,
      onSelect: onSuggestBookmarks,
    });
  }

  // The voices stay on this PC, so a meeting kept out of AI is offered too. Off: the item says why, and the next one opens the setting.
  const people: MenuItemSpec[] = onRecognizePeople
    ? [
        {
          id: "recognize-people",
          label: recognizing ? t("recognize.working") : t("recognize.action"),
          help: !recognizeOn ? t("recognize.offReason") : isLive ? t("actionRow.recognizeLive") : t("recognize.help"),
          icon: UserCheck,
          tone: "ai",
          disabled: !recognizeOn || isLive || recognizing,
          onSelect: () => void onRecognizePeople(meeting.id),
        },
        ...(!recognizeOn
          ? [{ id: "recognize-people-settings", label: t("recognize.openSettings"), help: t("recognize.openSettingsTip"), icon: Settings, onSelect: () => openPeopleSettings() } satisfies MenuItemSpec]
          : []),
      ]
    : [];

  const first = (list: MenuItemSpec[], section: string) => list.map((it, i) => (i === 0 ? { ...it, section } : it));
  const items: MenuItemSpec[] = [
    ...first(fromTranscript, t("actionRow.sections.transcript")),
    ...first([memory.suggest, ...people, memory.model], t("actionRow.sections.people")),
  ];
  const busy = !!(isSummaryGenerating || isActionsExtracting || isBookmarksSuggesting || memory.running || recognizing);

  return (
    <>
      <Menu
        label={t("tabs.aiActions")}
        items={items}
        renderTrigger={(props, state) => (
          <Tooltip content={<KeyActionTip name={t("tabs.aiActions")} effect={t("help.aiActions")} />}>
            <Button
              {...props}
              size="sm"
              variant="ghost"
              aria-label={t("tabs.aiActions")}
              aria-busy={busy || undefined}
              className={cn(
                "bg-[hsl(var(--violet-text)/0.12)] text-violet-400 hover:bg-[hsl(var(--violet-text)/0.2)] hover:text-violet-400",
                state.open && "bg-[hsl(var(--violet-text)/0.2)]",
              )}
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
              <span className="meeting-actions-label">{t("tabs.ai")}</span>
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            </Button>
          </Tooltip>
        )}
      />
      {memory.dialogs}
    </>
  );
}
