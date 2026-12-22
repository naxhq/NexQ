import { Suspense, useState, useCallback, useEffect, useRef } from "react";
import { useShortcutLabel } from "../hooks/useShortcutLabel";
import { useMeetingStore } from "../stores/meetingStore";
import { useConfigStore } from "../stores/configStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { showToast } from "../stores/toastStore";
import { lazyNamed } from "../lib/lazyNamed";
import { useT } from "../i18n";

// Past meetings open in their own chunk.
const MeetingDetails = lazyNamed(() => import("./meeting-details/MeetingDetailsContainer"), "MeetingDetails");
import { MeetingSetupModal, type MeetingSetupChoice } from "./MeetingSetupModal";
import { NEXQ_VERSION, NEXQ_DEVELOPER } from "../lib/version";
import { ServiceStatusBar } from "../components/ServiceStatusBar";
import { showMeetingOverlay } from "../lib/windows";
import { meetingIsStarting } from "../lib/meetingRuns";
import { endMeetingFromThisWindow } from "../hooks/useUpdater";
import { Dialog, Button, Tooltip } from "../ui";
import { KeyActionTip } from "./KeyActionTip";
import { WorkspaceActionsProvider } from "../workspace/WorkspaceActions";
import { WorkspaceHome } from "../workspace/WorkspaceHome";
import { SkipLinks, useRegionKeys } from "../workspace/regions";
import { DatabaseProblemScreen } from "../workspace/DatabaseProblemScreen";
import type { AudioMode, AIScenario } from "../lib/types";
import { SttSetupBlockedError } from "../lib/sttSetup";
import { Settings, Radio } from "lucide-react";
import { LauncherStealthButton } from "./LauncherStealthButton";
import { LauncherKeepOnTopButton } from "./LauncherKeepOnTopButton";
import { TitleBar } from "../components/TitleBar";
import { ImportRecordingDialog } from "./import/ImportRecordingDialog";
import { MediaDropLayer } from "./import/MediaDropLayer";
import { NextMeetingLine } from "./NextMeetingLine";
import { TruncatedText } from "../ui/TruncatedText";

/** What the person chose in the setup dialog, kept while the running meeting is dealt with. */
interface PendingSetup extends MeetingSetupChoice {
  audioMode: AudioMode;
  scenario: AIScenario;
}

/**
 * The launcher window: a header, the workspace home (rail and meeting list, then
 * the chat and Library, or a past meeting's details beside the list), and the footer. Meetings started here are filed in
 * the workspace that is open.
 */
export function LauncherView() {
  const t = useT("launcher");
  const setCurrentView = useMeetingStore((s) => s.setCurrentView);
  const startMeetingFlow = useMeetingStore((s) => s.startMeetingFlow);
  const activeMeeting = useMeetingStore((s) => s.activeMeeting);
  const selectedMeetingId = useMeetingStore((s) => s.selectedMeetingId);
  const setSelectedMeetingId = useMeetingStore((s) => s.setSelectedMeetingId);
  const loadRecentMeetings = useMeetingStore((s) => s.loadRecentMeetings);
  const openId = useWorkspaceStore((s) => s.openId);
  const database = useWorkspaceStore((s) => s.database);

  const meetingAudioConfig = useConfigStore((s) => s.meetingAudioConfig);
  const settingsKeys = useShortcutLabel("settings");
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  // A start error describes the setup it failed with: changing the audio setup makes it stale.
  useEffect(() => setStartError(null), [meetingAudioConfig]);
  const [showConflictPrompt, setShowConflictPrompt] = useState(false);
  const [showMeetingSetup, setShowMeetingSetup] = useState(false);
  // What was chosen in the setup dialog while a meeting still runs: used when "End and start new" goes ahead.
  const pendingMeetingSetup = useRef<PendingSetup | null>(null);

  // A brief source or a chat answer asks to open something: `useWorkspaceOpenRequests` (App) listens for it,
  // for the whole life of this window, not only while this view is on screen.

  useEffect(() => {
    // Opening the app never starts a meeting. One starts from a detected call (its policy decides),
    // from a shortcut or the tray, or when the person presses Start.
    loadRecentMeetings();
  }, [loadRecentMeetings]);

  const begin = useCallback(
    async (setup: PendingSetup, toast: string) => {
      // Another start (the tray's, Ctrl+M's) is under way: a second would make a second meeting.
      if (meetingIsStarting()) return;
      setIsStarting(true);
      setStartError(null);
      try {
        await startMeetingFlow(undefined, setup.audioMode, setup.scenario, { workspaceId: setup.workspaceId, borrowed: setup.borrowed, roomMic: setup.roomMic });
        showToast(toast, "success");
      } catch (err) {
        const msg = err instanceof Error ? err.message : t("view.startFailed");
        // A side that needs setup was already told (a toast with a button to the STT settings): say it once.
        if (!(err instanceof SttSetupBlockedError)) {
          setStartError(msg);
          showToast(msg, "error");
        }
      } finally {
        setIsStarting(false);
      }
    },
    [startMeetingFlow, t],
  );

  // Start meeting: the setup dialog always opens first, so what is chosen is never lost.
  const handleStartMeeting = useCallback(() => setShowMeetingSetup(true), []);

  const handleSetupConfirm = useCallback(
    (audioMode: AudioMode, scenario: AIScenario, choice: MeetingSetupChoice) => {
      setShowMeetingSetup(false);
      const setup: PendingSetup = { audioMode, scenario, ...choice };
      if (useMeetingStore.getState().activeMeeting) {
        // A meeting still runs: keep the choice for "End current and start new".
        pendingMeetingSetup.current = setup;
        setShowConflictPrompt(true);
        return;
      }
      void begin(setup, t("view.meetingStarted"));
    },
    [begin, t],
  );

  const closeConflict = useCallback(() => {
    pendingMeetingSetup.current = null;
    setShowConflictPrompt(false);
  }, []);

  const handleEndAndStartNew = useCallback(async () => {
    setShowConflictPrompt(false);
    const setup = pendingMeetingSetup.current;
    pendingMeetingSetup.current = null;
    setIsStarting(true);
    setStartError(null);
    try {
      // The overlay saves its own data: wait until every window has ended it.
      if (!(await endMeetingFromThisWindow())) {
        throw new Error(t("view.saveFailed"));
      }
      await startMeetingFlow(undefined, setup?.audioMode, setup?.scenario, setup ? { workspaceId: setup.workspaceId, borrowed: setup.borrowed, roomMic: setup.roomMic } : undefined);
      showToast(t("view.newMeetingStarted"), "success");
    } catch (err) {
      if (!(err instanceof SttSetupBlockedError)) setStartError(err instanceof Error ? err.message : t("view.startFailedShort"));
    } finally {
      setIsStarting(false);
    }
  }, [startMeetingFlow, t]);

  const handleOpenMeeting = useCallback(
    (meetingId: string, atMs?: number | null) => {
      if (activeMeeting?.id === meetingId) {
        showMeetingOverlay().catch(() => {});
        return;
      }
      if (typeof atMs === "number") useMeetingStore.getState().openMeetingAt(meetingId, atMs);
      else setSelectedMeetingId(meetingId);
    },
    [activeMeeting, setSelectedMeetingId],
  );

  const closeReader = useCallback(() => setSelectedMeetingId(null), [setSelectedMeetingId]);

  useRegionKeys();

  const handleReturnToMeeting = useCallback(() => {
    showMeetingOverlay().catch(() => {});
  }, []);

  return (
    <WorkspaceActionsProvider>
      <div className="flex h-full flex-col bg-background">
        <SkipLinks reading={!!selectedMeetingId} />
        <TitleBar
          center={
            activeMeeting && (
              <button
                onClick={handleReturnToMeeting}
                className="flex min-w-0 max-w-[24rem] cursor-pointer items-center gap-2 rounded-full border border-success/30 bg-success/10 py-1 pl-3 pr-1.5 outline-none transition-colors hover:bg-success/15 ui-focus ui-focus-pill"
              >
                <Radio className="h-3 w-3 shrink-0 text-success" aria-hidden="true" />
                <TruncatedText text={activeMeeting.title} className="ui-meta font-medium text-foreground" />
                <span className="ui-meta shrink-0 rounded-full bg-success/20 px-2 py-0.5 font-semibold text-success">{t("view.returnToMeeting")}</span>
              </button>
            )
          }
          actions={
            <>
              <LauncherStealthButton />
              <LauncherKeepOnTopButton />
              <Tooltip content={<KeyActionTip name={t("view.settingsName")} shortcut={settingsKeys} effect={t("help.settings")} />}>
                <button
                  onClick={() => setCurrentView("settings")}
                  className="cursor-pointer rounded-lg p-2 text-muted-foreground outline-none transition-colors hover:bg-secondary hover:text-foreground ui-focus ui-r-lg"
                  aria-label={settingsKeys ? t("view.settings", { shortcut: settingsKeys }) : t("view.settingsName")}
                >
                  <Settings className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tooltip>
            </>
          }
        />

        <NextMeetingLine enabled={!activeMeeting && !database && !selectedMeetingId} />

        {startError && (
          <p role="alert" className="ui-body border-b border-destructive/30 bg-destructive/5 px-5 py-1.5 text-destructive">
            {startError}
          </p>
        )}

        <div className="min-h-0 flex-1 overflow-hidden">
          {database ? (
            // The meetings file can't be used: nothing to list, ask or start from. Settings and the footer stay.
            <DatabaseProblemScreen problem={database} />
          ) : (
            // A past meeting opens beside the meeting list (the reader), not over the whole launcher.
            <WorkspaceHome
              starting={isStarting}
              onStart={handleStartMeeting}
              onOpenMeeting={handleOpenMeeting}
              readingId={selectedMeetingId}
              onCloseReader={closeReader}
              reader={
                selectedMeetingId ? (
                  <Suspense fallback={null}>
                    <MeetingDetails key={selectedMeetingId} meetingId={selectedMeetingId} onBack={closeReader} />
                  </Suspense>
                ) : null
              }
            />
          )}
        </div>

        <footer id="region-footer" data-region tabIndex={-1} aria-label={t("view.status")} className="flex items-center justify-between border-t border-border outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60">
          <ServiceStatusBar />
          <div className="flex shrink-0 items-center gap-2 whitespace-nowrap pr-5 ui-meta text-muted-foreground">
            <span className="hidden min-[900px]:inline">&copy; {new Date().getFullYear()} {NEXQ_DEVELOPER}</span>
            <span className="hidden text-muted-foreground/60 min-[900px]:inline">|</span>
            <span className="font-medium">NexQ v{NEXQ_VERSION}</span>
          </div>
        </footer>

        <ImportRecordingDialog />
        <MediaDropLayer />

        <MeetingSetupModal
          open={showMeetingSetup}
          workspaceId={openId}
          onStart={handleSetupConfirm}
          onCancel={() => setShowMeetingSetup(false)}
        />

        <Dialog
          open={showConflictPrompt}
          onClose={closeConflict}
          title={t("view.conflict.title")}
          description={t("view.conflict.description", { title: activeMeeting?.title ?? t("view.conflict.aMeeting") })}
          size="sm"
          footer={
            <>
              <Button  onClick={closeConflict}>
                {t("view.conflict.cancel")}
              </Button>
              <Button
                
                onClick={() => {
                  closeConflict();
                  handleReturnToMeeting();
                }}>
                {t("view.conflict.return")}
              </Button>
              <Button variant="primary"  onClick={handleEndAndStartNew}>
                {t("view.conflict.endAndStart")}
              </Button>
            </>
          }
        />
      </div>
    </WorkspaceActionsProvider>
  );
}
