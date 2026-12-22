import type { MeetingSummary, WorkspaceSummary } from "../lib/types";
import { groupMeetingsByDate } from "../workspace/meetingGroups";
import { MeetingCard } from "./MeetingCard";
import { NOT_FILED, isUnfiledHome } from "../workspace/unfiled";
import { useT } from "../i18n";

interface RecentMeetingsProps {
  meetings: MeetingSummary[];
  onSelect: (meetingId: string) => void;
  onDelete: (meetingId: string) => void;
  onRename: (meetingId: string, newTitle: string) => void;
  favorites?: Set<string>;
  onToggleFavorite?: (meetingId: string) => void;
  activeMeetingId?: string | null;
  /** The meeting open in the reader: its row is marked. */
  selectedMeetingId?: string | null;
  /** Shown when the list is empty. */
  empty?: React.ReactNode;
  /** Search everywhere: name the workspace each meeting is filed in. */
  workspaces?: WorkspaceSummary[];
  /** Keep a meeting out of AI, or allow it again (the context menu offers it when this is given). */
  onSetPrivate?: (meetingId: string, value: boolean) => void | Promise<void>;
  /** Write the summary of a meeting that has none (the context menu offers it when this is given). */
  onSummarize?: (meetingId: string) => void | Promise<void>;
  /** Ask for memory suggestions from a past meeting (the context menu offers it when this is given). */
  onSuggestMemory?: (meeting: MeetingSummary) => void | Promise<void>;
  /** Match the voices of a past meeting with the people you named (the context menu offers it when this is given). */
  onRecognizePeople?: (meetingId: string) => void | Promise<void>;
}

/** Meetings grouped by when they happened: Today, Yesterday, This week, Earlier. */
export function RecentMeetings({
  meetings,
  onSelect,
  onDelete,
  onRename,
  favorites,
  onToggleFavorite,
  activeMeetingId,
  selectedMeetingId,
  empty,
  workspaces,
  onSetPrivate,
  onSummarize,
  onSuggestMemory,
  onRecognizePeople,
}: RecentMeetingsProps) {
  const t = useT("launcher");
  if (meetings.length === 0) {
    return (
      <div className="px-3 py-8 text-center">
        {empty ?? (
          <>
            <p className="ui-section text-foreground">{t("recent.empty")}</p>
            <p className="ui-meta mt-1 text-muted-foreground">{t("recent.emptyHint")}</p>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {groupMeetingsByDate(meetings).map((group) => (
        <section key={group.label} aria-label={group.label}>
          {/* A section label: small caps, the count, and a rule that runs on. Stays in view while its meetings scroll. */}
          <h3 className="ui-meta sticky top-0 z-[1] -mx-1 mb-1 flex items-center gap-2 bg-background/95 px-3 py-1 font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
            <span>{group.label}</span>
            <span className="font-medium tabular-nums text-muted-foreground/80" aria-hidden="true">
              {group.meetings.length}
            </span>
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
          </h3>
          <div className="space-y-1">
            {group.meetings.map((meeting) => (
              <MeetingCard
                key={meeting.id}
                meeting={meeting}
                onSelect={onSelect}
                onDelete={onDelete}
                onRename={onRename}
                isFavorite={favorites?.has(meeting.id) ?? false}
                onToggleFavorite={onToggleFavorite}
                isLive={meeting.id === activeMeetingId}
                selected={!!selectedMeetingId && meeting.id === selectedMeetingId}
                canMove={!!workspaces && workspaces.length > 1}
                onSetPrivate={onSetPrivate}
                onSummarize={onSummarize}
                onSuggestMemory={onSuggestMemory}
                onRecognizePeople={onRecognizePeople}
                workspace={workspaces ? (isUnfiledHome(meeting.workspace_id) ? NOT_FILED : workspaces.find((w) => w.id === (meeting.workspace_id ?? "general"))) : undefined}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
