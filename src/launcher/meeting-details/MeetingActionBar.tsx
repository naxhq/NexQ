import { useCallback, useEffect, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { MEETING_SCOPE_EVENT, type MeetingScopeChanged } from "../../stores/workspaceStore";
import { Lock, Pin } from "lucide-react";
import type { Meeting } from "../../lib/types";
import { setMeetingKeep } from "../../lib/ipc";
import { setMeetingAiPrivate, useMeetingAiPrivate } from "../../lib/meetingPrivacy";
import { keepTooltip } from "../../lib/retentionConfig";
import { cn } from "../../lib/utils";
import { useMeetingStore } from "../../stores/meetingStore";
import { showToast } from "../../stores/toastStore";
import { BubbleText, BubbleTitle, Button, Tooltip } from "../../ui";
import i18n, { useT } from "../../i18n";
import { MoveMeetingMenu } from "../../workspace/MoveMeetingMenu";
import { KeyActionTip } from "../KeyActionTip";
import { ExportDropdown } from "./ExportDropdown";
import { MeetingAiMenu, type MeetingAiMenuProps } from "./MeetingAiMenu";

/** What the AI menu runs, and whether it is running. The meeting page decides how; the menu only lists them. */
export type MeetingAiActions = Pick<
  MeetingAiMenuProps,
  "onGenerateSummary" | "onExtractActions" | "onSuggestBookmarks" | "onRecognizePeople" | "isSummaryGenerating" | "isActionsExtracting" | "isBookmarksSuggesting"
>;

/** A toggle that is on reads as on: tinted, with the pressed state said to a screen reader. */
const TOGGLE_ON = "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary";

/**
 * The actions of a past meeting, in one row beside its title, in three groups:
 *   AI (violet): everything the AI does with the meeting, in one menu.
 *   Organize: Keep, the workspace it is filed in, Keep out of AI.
 *   Share: Export.
 * When the row is narrow the words go and the icons stay (see `.meeting-actions` in index.css); every
 * button keeps its name for a screen reader and says what it does on hover.
 */
export function MeetingActionBar({ meeting, ai }: { meeting: Meeting; ai?: MeetingAiActions }) {
  const t = useT("meeting");
  const [home, setHome] = useState(meeting.workspace_id ?? "general");
  useEffect(() => setHome(meeting.workspace_id ?? "general"), [meeting.workspace_id, meeting.id]);
  // The list beside the reader can move this meeting too.
  useEffect(() => {
    const stop = listen<MeetingScopeChanged>(MEETING_SCOPE_EVENT, ({ payload }) => {
      if (payload.meetingId === meeting.id) setHome(payload.home);
    }).catch(() => undefined);
    return () => { void stop.then((unlisten) => unlisten?.()); };
  }, [meeting.id]);
  const [kept, setKept] = useState(meeting.keep_forever === true);
  useEffect(() => setKept(meeting.keep_forever === true), [meeting.keep_forever, meeting.id]);
  const aiPrivate = useMeetingAiPrivate(meeting);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const activeMeetingId = useMeetingStore((s) => s.activeMeeting?.id);
  const loadRecentMeetings = useMeetingStore((s) => s.loadRecentMeetings);
  // A meeting is kept out of AI after it ends: while it runs, the notes, the brief and Assist work on it.
  const isLive = meeting.id === activeMeetingId;
  const waitsForEnd = isLive && !aiPrivate;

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

  const keepName = kept ? t("header.kept") : t("header.keep");

  return (
    <div role="group" aria-label={t("actionRow.label")} className="meeting-actions ml-auto flex flex-wrap items-center justify-end gap-x-1 gap-y-1.5" data-testid="meeting-actions">
      <Group name={t("actionRow.groups.ai")}>
        <MeetingAiMenu meeting={meeting} home={home} aiPrivate={aiPrivate} isLive={isLive} {...ai} />
      </Group>
      <Divider />
      <Group name={t("actionRow.groups.organize")}>
        <Tooltip content={<KeyActionTip name={keepName} effect={keepTooltip()} />}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void toggleKeep()}
            aria-pressed={kept}
            aria-label={keepName}
            className={cn(kept && TOGGLE_ON)}
          >
            <Pin className="h-3.5 w-3.5" fill={kept ? "currentColor" : "none"} aria-hidden="true" />
            <span className="meeting-actions-label">{keepName}</span>
          </Button>
        </Tooltip>
        <MoveMeetingMenu meetingId={meeting.id} currentWorkspaceId={home} variant="bar" buttonLabel={t("actionRow.workspace")} onMoved={setHome} />
        <Tooltip
          content={
            <>
              <BubbleTitle>{t("header.aiPrivate")}</BubbleTitle>
              <BubbleText>{t(waitsForEnd ? "header.aiPrivateLiveTip" : "header.aiPrivateHelp")}</BubbleText>
            </>
          }
        >
          <Button
            size="sm"
            variant="ghost"
            role="switch"
            data-chip=""
            aria-checked={aiPrivate}
            aria-disabled={waitsForEnd || undefined}
            aria-label={t("header.aiPrivate")}
            disabled={savingPrivacy}
            onClick={() => void toggleAiPrivate()}
            className={cn(aiPrivate && TOGGLE_ON, waitsForEnd && "opacity-60")}
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="meeting-actions-label meeting-actions-label-long">{t("header.aiPrivate")}</span>
          </Button>
        </Tooltip>
      </Group>
      <Divider />
      <Group name={t("actionRow.groups.share")}>
        <ExportDropdown meeting={meeting} />
      </Group>
    </div>
  );
}

function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={name} className="flex items-center gap-1">
      {children}
    </div>
  );
}

function Divider() {
  return <span aria-hidden="true" className="meeting-actions-divider mx-1.5 h-4 w-px shrink-0 bg-border" />;
}
