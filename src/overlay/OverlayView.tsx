import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OVERLAY_MOTION_CSS } from "./overlayMotion";
import { useIsLight } from "../lib/themeText";
import { nextOpacityLevel, overlayAlphas, readThemeColours, transparencyFor, transparencyVars } from "./backing";
import { OpacityLevelIndicator } from "./OpacityLevelIndicator";
import { useMeetingStore } from "../stores/meetingStore";
import { scenarioTemplateById, useScenarioStore } from "../stores/scenarioStore";
import { useTranslationStore } from "../stores/translationStore";
import { showToast } from "../stores/toastStore";
import { translateBatch } from "../lib/ipc";
import { TranscriptPanel } from "./TranscriptPanel";
import { QuestionPanel } from "./QuestionDetector";
import { AIResponsePanel } from "./AIResponsePanel";
import { ModeButtons } from "./ModeButtons";
import { ServiceStatusBar } from "../components/ServiceStatusBar";
import { DevLogEmbedded } from "../components/DevLogPanel";
import { CallLogPanel } from "../calllog/CallLogPanel";
import { SpeakerStatsPanel } from "./SpeakerStatsPanel";
import { BookmarkToast } from "./BookmarkToast";
import { BookmarkPanel } from "./BookmarkPanel";
import { useBookmarkHotkey } from "../hooks/useBookmarkHotkey";
import { useMeetingShortcuts } from "../hooks/useMeetingShortcuts";
import { useConfigStore } from "../stores/configStore";
import { useSpeakerDetection } from "../hooks/useSpeakerDetection";
import { useTopicDetection } from "../hooks/useTopicDetection";
import { useTranslation } from "../hooks/useTranslation";
import { MODE_COLORS } from "../lib/speakerColors";
import { noteMeetingWindow, showLauncherWindow } from "../lib/windows";
import { SCREENSHOT_EVENT } from "../lib/screenCapture";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useDemoStore } from "../demo/demoStore";
import {
  Dock,
  LayoutMenuButton,
  DEFAULT_PANELS,
  type DockPanelDef,
  type DockState,
  type LayoutStorage,
  type PanelId,
  useDockState,
} from "./dock";
import { focusTooltip, focusMode, isShowing, nextFocus, toggleAction } from "./dockControl";
import { hideTransient, readDock } from "./dockPersistence";
import { TranscriptTabMeters } from "./TranscriptPanel";
import { SHORT_ASSISTANT_PX, SHORT_TRANSCRIPT_PX, useElementSize } from "./useElementSize";
import { NotesPanel } from "./panels/NotesPanel";
import { BriefPanel } from "./panels/BriefPanel";
import { PointsPanel } from "./panels/PointsPanel";
import {
  GripHorizontal,
  Minus,
  Settings,
  Square,
  Activity,
  Terminal,
  BarChart3,
  Bookmark,
  Globe,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Columns2,
  PanelLeftClose,
  MoreHorizontal,
  PanelRightClose,
  Eye,
  ScreenShare,
  ScreenShareOff,
  Pin,
  PinOff,
} from "lucide-react";
import { Kbd, Menu, Tooltip, type MenuItemSpec } from "../ui";
import { toggleStealthMode } from "../hooks/useGlobalShortcut";
import { useKeepOnTop } from "../hooks/useKeepOnTop";
import { formatShortcut, isMacPlatform } from "../lib/shortcutLabel";
import { useMeetingShortcutHints } from "../hooks/useMeetingShortcutHints";
import { globalShortcutOn } from "../lib/shortcuts";
import { useStealthSupported } from "../lib/stealthSupport";
import { formatDuration } from "../lib/utils";
import { MeetingWorkspaceChip } from "../workspace/MeetingWorkspaceChip";
import { useT } from "../i18n";
import { ActionTip } from "./ActionTip";
import { TruncatedText } from "../ui/TruncatedText";

/** Panels the header buttons and keys open on the fly; Escape closes the last of them. */
/** Below this header width the view toggles collapse into one menu. */
const COMPACT_HEADER_PX = 1040;
const AUXILIARY: PanelId[] = ["stats", "bookmarks", "calllog", "devlog"];
/** Raised by the Ask key (useGlobalShortcut): the Ask box must be on screen. */
const ASK_TOGGLE_EVENT = "nexq:toggle-ask-input";
/** The meeting the dock was last set up for in this window, so a remount of the same meeting keeps its panels. */
let lastDockMeeting: string | null = null;
/** Settings opened from this header replaces the meeting view; when it closes, focus goes back to its button. */
let returnFocusToSettings = false;

// ════════════════════════════════════════════════════════════════
export function OverlayView() {
  const t = useT("overlay");
  const activeMeeting = useMeetingStore((s) => s.activeMeeting);
  const recordingEnabled = useConfigStore((s) => s.recordingEnabled);
  const audioMode = useMeetingStore((s) => s.audioMode);
  const endMeetingFlow = useMeetingStore((s) => s.endMeetingFlow);
  const setCurrentView = useMeetingStore((s) => s.setCurrentView);
  // The running meeting's scenario, by its own id: the Active Scenario of Settings is only the default of the next start.
  const meetingScenario = useMeetingStore((s) => s.aiScenario);
  // A custom scenario deleted while the meeting runs keeps its chip: the name it started with (its prompt stays in the
  // backend, where the answers read it).
  const startedName = useMeetingStore((s) => s.aiScenarioName);
  const scenarioName = useScenarioStore((s) => {
    const live = scenarioTemplateById(meetingScenario, s.customScenarios, s.scenarioOverrides);
    const gone = live.id !== meetingScenario;
    return gone && startedName ? startedName : live.name;
  });
  const meetingId = activeMeeting?.id ?? "";
  const isLight = useIsLight();
  const overlayOpacity = useConfigStore((s) => s.overlayOpacity);
  // Every level is really see-through (window and panels both take their alpha from it); text and icons
  // stay readable through a halo of the window colour behind them (see backing.ts). Where the theme's
  // colours cannot be read (no CSS), nothing is added.
  const transparency = useMemo(() => {
    const c = readThemeColours();
    return c.background[0] + c.background[1] + c.background[2] === 0 && c.foreground[0] === 0 ? null : transparencyFor(c, overlayOpacity);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayOpacity, isLight]);
  const windowAlpha = overlayAlphas(overlayOpacity).window;
  const transparencyStyle = transparency ? (transparencyVars(transparency) as React.CSSProperties) : undefined;

  useEffect(() => {
    if (!returnFocusToSettings) return;
    returnFocusToSettings = false;
    document.querySelector<HTMLElement>('button[data-header-btn="settings"]')?.focus();
  }, []);

  // ── Dock: every panel of the window lives in one dock, mounted once ──
  // Only the overlay window saves the layout; the launcher's demo mode shows the
  // same view but never writes it (or anything else of the user's).
  const writable = useMemo(() => {
    try {
      return getCurrentWebviewWindow().label === "overlay" && !useDemoStore.getState().isDemoActive;
    } catch {
      return false;
    }
  }, []);
  const startup = useMemo(() => {
    const cfg = useConfigStore.getState();
    // A new meeting starts with the panels the last one opened on the fly closed again.
    const fresh = writable && lastDockMeeting !== meetingId;
    const saved = readDock(DEFAULT_PANELS, cfg.overlayDock);
    return {
      dock: fresh ? hideTransient(saved, cfg.overlayDockTransient) : saved,
      opened: fresh ? [] : cfg.overlayDockTransient.filter((p) => AUXILIARY.includes(p)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const storage = useMemo<LayoutStorage | undefined>(
    () => (writable ? { save: (st: DockState) => useConfigStore.getState().setOverlayDock(st) } : undefined),
    [writable],
  );
  const { state: dock, dispatch: dockDispatch } = useDockState(DEFAULT_PANELS, storage, 500, startup.dock);
  const layout = dock.layout;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  // Panels opened on the fly (S, K, the dev log key, the header): Escape closes the last one.
  const openedRef = useRef<PanelId[]>(startup.opened);
  const rememberOpened = useCallback(() => {
    if (writable) useConfigStore.getState().setOverlayDockTransient([...openedRef.current]);
  }, [writable]);
  useEffect(() => {
    if (!writable) return;
    lastDockMeeting = meetingId;
    if (useConfigStore.getState().overlayDockTransient.length && openedRef.current.length === 0) {
      useConfigStore.getState().setOverlayDockTransient([]);
    }
  }, [writable, meetingId]);

  const togglePanel = useCallback(
    (panel: PanelId) => {
      const l = layoutRef.current;
      if (isShowing(l, panel)) {
        openedRef.current = openedRef.current.filter((p) => p !== panel);
      } else if (AUXILIARY.includes(panel) && l.hidden.includes(panel)) {
        openedRef.current = [...openedRef.current.filter((p) => p !== panel), panel];
      }
      dockDispatch(toggleAction(l, panel));
      rememberOpened();
    },
    [dockDispatch, rememberOpened],
  );
  const openPanel = useCallback(
    (panel: PanelId) => {
      const l = layoutRef.current;
      if (AUXILIARY.includes(panel) && l.hidden.includes(panel)) {
        openedRef.current = [...openedRef.current.filter((p) => p !== panel), panel];
        rememberOpened();
      }
      dockDispatch({ type: "reveal", panel });
    },
    [dockDispatch, rememberOpened],
  );
  /** Escape: put away every panel opened on the fly, as before. The assistant is never one of them. */
  const closeLastPanel = useCallback(() => {
    for (const panel of openedRef.current) {
      if (!layoutRef.current.hidden.includes(panel)) dockDispatch({ type: "hide", panel });
    }
    openedRef.current = [];
    rememberOpened();
  }, [dockDispatch, rememberOpened]);

  // The overlay window stays mounted between meetings: a new meeting closes the panels
  // the last one opened on the fly (the arrangement itself stays).
  const seenMeeting = useRef(meetingId);
  useEffect(() => {
    if (seenMeeting.current === meetingId) return;
    seenMeeting.current = meetingId;
    for (const panel of openedRef.current) dockDispatch({ type: "hide", panel });
    openedRef.current = [];
    rememberOpened();
  }, [meetingId, dockDispatch, rememberOpened]);

  // A panel asks for another one (a note's time reveals the transcript).
  useEffect(() => {
    const on = (e: Event) => {
      const panel = (e as CustomEvent<{ panel?: PanelId }>).detail?.panel;
      if (panel) openPanel(panel);
    };
    window.addEventListener("nexq:reveal-panel", on);
    return () => window.removeEventListener("nexq:reveal-panel", on);
  }, [openPanel]);

  // A captured screenshot, or the Ask key, needs the Ask box: bring the assistant into
  // view whether it is hidden, behind another tab, a strip or locked in place.
  useEffect(() => {
    const reveal = () => dockDispatch({ type: "reveal", panel: "assistant" });
    window.addEventListener(SCREENSHOT_EVENT, reveal);
    window.addEventListener(ASK_TOGGLE_EVENT, reveal);
    return () => {
      window.removeEventListener(SCREENSHOT_EVENT, reveal);
      window.removeEventListener(ASK_TOGGLE_EVENT, reveal);
    };
  }, [dockDispatch]);

  // The old three-way button: split -> focus AI -> focus transcript, as strip collapse.
  const mode = focusMode(layout);
  const cycleLayout = () => {
    for (const a of nextFocus(layoutRef.current).actions) dockDispatch(a);
  };
  const statsOpen = isShowing(layout, "stats");
  const bookmarksOpen = isShowing(layout, "bookmarks");
  const logOpen = isShowing(layout, "calllog");
  const devLogOpen = isShowing(layout, "devlog");

  const mutedYou = useConfigStore((s) => s.mutedYou);
  const mutedThem = useConfigStore((s) => s.mutedThem);
  const toggleMuteYou = useConfigStore((s) => s.toggleMuteYou);
  const toggleMuteThem = useConfigStore((s) => s.toggleMuteThem);
  const stealthMode = useConfigStore((s) => s.stealthMode);
  // The launcher owns this key, so it isn't in the overlay's registration list.
  const stealthShortcut = useConfigStore((s) => globalShortcutOn("stealth", s.globalShortcutsOff, s.globalShortcutsOn) ? s.stealthShortcut : "");
  const setOverlayOpacity = useConfigStore((s) => s.setOverlayOpacity);
  // A click moves to the next level and shows it for a moment.
  const [levelShownAt, setLevelShownAt] = useState(0);
  const cycleOpacity = () => {
    setOverlayOpacity(nextOpacityLevel(overlayOpacity));
    setLevelShownAt(Date.now());
  };

  const autoTranslateActive = useTranslationStore((s) => s.autoTranslateActive);
  const setAutoTranslateActive = useTranslationStore((s) => s.setAutoTranslateActive);
  const displayMode = useTranslationStore((s) => s.displayMode);
  const setDisplayMode = useTranslationStore((s) => s.setDisplayMode);
  const targetLang = useTranslationStore((s) => s.targetLang);
  const batchProgress = useTranslationStore((s) => s.batchProgress);
  const isBatchTranslating = batchProgress !== null;

  // addBookmarkAtNow: used by the B key (useMeetingShortcuts) and the toolbar button
  const addBookmarkAtNow = useBookmarkHotkey();

  // Consolidated keyboard shortcuts for live meeting
  const shortcutActions = useMemo(
    () => ({
      addBookmark: addBookmarkAtNow,
      toggleStats: () => togglePanel("stats"),
      toggleBookmarks: () => togglePanel("bookmarks"),
      toggleMute: () => useConfigStore.getState().toggleMuteYou(),
      closeAllPanels: closeLastPanel,
      toggleDevLog: () => togglePanel("devlog"),
    }),
    [addBookmarkAtNow, togglePanel, closeLastPanel],
  );
  useMeetingShortcuts(shortcutActions);

  // Speaker detection from Deepgram diarization events
  useSpeakerDetection();

  // Live topic detection from backend events
  useTopicDetection();

  // Translation event subscriptions + auto-translate trigger
  useTranslation();

  const handleEndMeeting = useCallback(async () => {
    try { await endMeetingFlow(); showToast(t("toasts.meetingEnded"), "info"); }
    catch (err) { showToast(err instanceof Error ? err.message : t("toasts.endFailed"), "error"); }
  }, [endMeetingFlow, t]);

  const handleTranslateAll = useCallback(async () => {
    const meetingId = activeMeeting?.id;
    if (!meetingId || !targetLang) return;
    try {
      const { total, alreadyDone, newlyTranslated } = await translateBatch(meetingId, targetLang);
      if (newlyTranslated === 0) {
        showToast(t("toasts.alreadyTranslated", { total }), "info");
      } else if (alreadyDone > 0) {
        showToast(t("toasts.translatedSome", { newlyTranslated, alreadyDone, total }), "success");
      } else {
        showToast(t("toasts.translatedAll", { total }), "success");
      }
    } catch (err) {
      showToast(t("toasts.batchFailed", { error: String(err) }), "error");
    }
  }, [activeMeeting?.id, targetLang, t]);

  // Hide the overlay and show the dashboard; the overlay keeps its meeting
  // view, so RETURN, Ctrl+B or the tray bring it straight back.
  // Under stealth mode AND an active meeting, hide the overlay to the tray
  // instead of revealing the launcher — showing the dashboard full-size
  // during a meeting would leak NexQ to anyone looking at the screen.
  const stealthHide = stealthMode && !!activeMeeting;
  const handleMinimizeToDashboard = useCallback(async () => {
    if (stealthHide) {
      // Hide the overlay without revealing the launcher. If the window API
      // isn't available (should not happen inside Tauri), do nothing: under
      // stealth a silent click is better than a visible launcher.
      try {
        const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
        const overlay = await WebviewWindow.getByLabel("overlay");
        await overlay?.hide();
        await noteMeetingWindow(false);
      } catch (e) {
        console.warn("[overlay] stealth-hide fell through, overlay stays visible:", e);
      }
      return;
    }
    showLauncherWindow().catch(() => {});
  }, [stealthHide]);

  const meetingTitle = activeMeeting?.title || "NexQ";

  // A narrow window gives the header two rows, not three: the view toggles move into one menu
  // (every one still reachable, with its key and state).
  const [headerRef, headerSize] = useElementSize<HTMLDivElement>();
  const compactHeader = headerSize.w > 0 && headerSize.w < COMPACT_HEADER_PX;
  const opacityPercent = Math.round(overlayOpacity * 100);
  const { overlayKey } = useMeetingShortcutHints();
  const statsKey = overlayKey("stats");
  const bookmarksKey = overlayKey("bookmarks");
  const devLogKey = overlayKey("devLog");
  const moreItems: MenuItemSpec[] = [
    { id: "focus", label: focusTooltip(mode), onSelect: cycleLayout },
    { id: "stats", label: t("header.menu.stats"), hint: statsKey ? <Kbd>{statsKey}</Kbd> : undefined, checked: statsOpen, separatorBefore: true, onSelect: () => togglePanel("stats") },
    { id: "bookmarks", label: t("header.menu.bookmarks"), hint: bookmarksKey ? <Kbd>{bookmarksKey}</Kbd> : undefined, checked: bookmarksOpen, onSelect: () => togglePanel("bookmarks") },
    { id: "calllog", label: t("header.menu.callLog"), checked: logOpen, onSelect: () => togglePanel("calllog") },
    { id: "devlog", label: t("header.menu.devLog"), hint: devLogKey ? <Kbd>{devLogKey}</Kbd> : undefined, checked: devLogOpen, onSelect: () => togglePanel("devlog") },
    { id: "opacity", label: t("header.menu.transparency", { percent: opacityPercent }), separatorBefore: true, onSelect: cycleOpacity },
  ];

  // The header's names (they are also the buttons' accessible names) and their help.
  const muteYouLabel = mutedYou ? t("header.unmuteYou") : t("header.muteYou");
  const muteThemLabel = mutedThem ? t("header.unmuteThem") : t("header.muteThem");
  const muteKey = overlayKey("mute");
  // An action with no key (it lost a clash in Settings > Hotkeys) is named without one.
  const nameWithKey = (name: string, key: string) => (key ? t("header.withKey", { name, key }) : name);
  const statsLabel = nameWithKey(t("header.stats"), statsKey);
  const bookmarksLabel = nameWithKey(t("header.bookmarks"), bookmarksKey);
  const devLogLabel = nameWithKey(t("header.devLog"), devLogKey);
  const { on: keepOnTop, toggle: toggleKeepOnTop } = useKeepOnTop();
  const stealthKeys = formatShortcut(stealthShortcut);
  const stealthAvailable = useStealthSupported();
  // Without a key (it lost a clash in Settings > Hotkeys) the labels say nothing about one.
  const stealthLabel = stealthKeys
    ? stealthMode
      ? t("header.stealth.hiddenAria", { shortcut: stealthKeys })
      : t("header.stealth.visibleAria", { shortcut: stealthKeys })
    : stealthMode
      ? t("header.stealth.hiddenAriaNoKey")
      : t("header.stealth.visibleAriaNoKey");
  const backKeys = overlayKey("switchView");
  const minimizeName = stealthHide
    ? isMacPlatform()
      ? t("header.minimize.menuBar")
      : t("header.minimize.tray")
    : t("header.minimize.dashboard");
  const minimizeLabel = backKeys ? t("header.minimize.aria", { name: minimizeName, shortcut: backKeys }) : minimizeName;

  // Each panel keeps its identity (a stable element at a stable place), so none of
  // them remounts when the layout changes.
  // A short area keeps the lines and drops the toolbars around them.
  const [transcriptRef, transcriptSize] = useElementSize<HTMLDivElement>();
  const [assistantRef, assistantSize] = useElementSize<HTMLDivElement>();
  const shortTranscript = transcriptSize.h > 0 && transcriptSize.h < SHORT_TRANSCRIPT_PX;
  const shortAssistant = assistantSize.h > 0 && assistantSize.h < SHORT_ASSISTANT_PX;
  const panels = {
    transcript: {
      title: t("panels.transcript"),
      reading: true,
      // At the smallest window the lines come first: a few of them stay readable beside the Assistant.
      minH: 144,
      node: (
        <div ref={transcriptRef} className="flex min-h-0 flex-1 flex-col overflow-hidden p-2.5">
          <TranscriptPanel short={shortTranscript} onOpenDevLog={() => openPanel("devlog")} />
        </div>
      ),
    },
    assistant: {
      title: t("panels.assistant"),
      reading: true,
      minH: 124,
      node: (
        <div ref={assistantRef} className="flex min-h-0 flex-1 flex-col gap-2 p-2.5">
          <QuestionPanel />
          <div className="flex shrink-0 items-center gap-1 border-b border-border/20 pb-1.5">
            <ModeButtons />
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            <AIResponsePanel short={shortAssistant} />
          </div>
        </div>
      ),
    },
    notes: { title: t("panels.notes"), reading: true, node: <NotesPanel /> },
    brief: { title: t("panels.brief"), reading: true, node: <BriefPanel /> },
    points: { title: t("panels.points"), reading: true, node: <PointsPanel /> },
    bookmarks: {
      title: t("panels.bookmarks"),
      node: (
        <div className="min-h-0 flex-1 overflow-y-auto [&>div]:max-h-none">
          <BookmarkPanel />
        </div>
      ),
    },
    stats: {
      title: t("panels.stats"),
      node: (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
          <SpeakerStatsPanel isOpen />
        </div>
      ),
    },
    calllog: { title: t("panels.calllog"), reading: true, node: <CallLogPanel embedded onClose={() => togglePanel("calllog")} /> },
    devlog: { title: t("panels.devlog"), node: <DevLogEmbedded onClose={() => togglePanel("devlog")} /> },
  } satisfies Record<string, DockPanelDef>;
  const menuPanels = useMemo(
    () => Object.fromEntries(Object.entries(panels).map(([id, p]) => [id, { title: p.title }])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t],
  );

  return (
    <div className="overlay-bg flex h-full flex-col rounded-xl border border-border/20 shadow-xl" style={{ background: `hsl(var(--background) / ${windowAlpha.toFixed(3)})`, backdropFilter: overlayOpacity > 0.9 ? "blur(12px) saturate(1.1)" : "none", ...transparencyStyle }}>

      <style>{OVERLAY_MOTION_CSS}</style>
      {/* ═══ HEADER ═══ */}
      <div
        ref={headerRef}
        className="no-select flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 cursor-move"
        data-tauri-drag-region
        style={{ borderBottom: "1px solid hsl(var(--border) / 0.12)" }}
      >
        <div className="flex min-w-0 items-center gap-2.5" data-tauri-drag-region>
          <GripHorizontal className="h-3 w-3 text-muted-foreground/40" />
          <TruncatedText text={meetingTitle} className="text-xs font-semibold text-foreground/90 max-w-[160px]" />
          {recordingEnabled && (
            <div className="flex items-center gap-1.5 rounded-full bg-destructive/20 px-2.5 py-0.5 ring-1 ring-destructive/10" role="status" aria-label={t("header.recording")}>
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-destructive" />
              </span>
              <span className="text-meta font-semibold text-destructive tracking-wide">{t("header.rec")}</span>
            </div>
          )}
          {/* Mode badge */}
          <span
            className="text-[9px] font-bold tracking-wider px-1.5 py-0.5 rounded"
            style={{ color: audioMode === "online" ? "hsl(var(--primary-text))" : "hsl(var(--violet-text))", backgroundColor: MODE_COLORS[audioMode].bg }}
          >
            {audioMode === "online" ? t("header.online") : t("header.inPerson")}
          </span>
          {/* Scenario chip */}
          <span className="text-[10px] text-muted-foreground px-1.5 py-0.5 rounded bg-white/5">
            {scenarioName}
          </span>
          {meetingId && <MeetingWorkspaceChip meetingId={meetingId} />}
          <ElapsedClock />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1">
          {/* Mute controls */}
          <Tooltip content={<ActionTip name={muteYouLabel} shortcut={muteKey} help={mutedYou ? t("header.help.unmuteYou") : t("header.help.muteYou")} />}>
          <button
            onClick={toggleMuteYou}
            className={`rounded-lg p-2 transition-all duration-150 cursor-pointer ${
              mutedYou
                ? "bg-destructive/15 text-destructive hover:bg-destructive/25"
                : "text-muted-foreground/60 hover:bg-accent/60 hover:text-foreground"
            }`}
            aria-label={muteYouLabel}
            aria-pressed={mutedYou}
          >
            {mutedYou ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          </button>
          </Tooltip>
          <Tooltip content={<ActionTip name={muteThemLabel} help={mutedThem ? t("header.help.unmuteThem") : t("header.help.muteThem")} />}>
          <button
            onClick={toggleMuteThem}
            className={`rounded-lg p-2 transition-all duration-150 cursor-pointer ${
              mutedThem
                ? "bg-destructive/15 text-destructive hover:bg-destructive/25"
                : "text-muted-foreground/60 hover:bg-accent/60 hover:text-foreground"
            }`}
            aria-label={muteThemLabel}
            aria-pressed={mutedThem}
          >
            {mutedThem ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          </Tooltip>
          <div className="w-px h-3.5 bg-border/20 mx-0.5" />
          {!compactHeader && <HeaderBtn
            icon={mode === "split" ? <Columns2 className="h-3.5 w-3.5" /> : mode === "ai" ? <PanelLeftClose className="h-3.5 w-3.5" /> : <PanelRightClose className="h-3.5 w-3.5" />}
            onClick={cycleLayout}
            label={focusTooltip(mode)}
            tip={<ActionTip name={focusTooltip(mode)} help={t("header.help.focus")} />}
          />}
          <LayoutMenuButton state={dock} dispatch={dockDispatch} panels={menuPanels} />
          <div className="w-px h-3.5 bg-border/20 mx-0.5" />
          {compactHeader ? (
            <Menu
              label={t("header.more")}
              align="end"
              items={moreItems}
              renderTrigger={(props, { open }) => (
                <Tooltip content={<ActionTip name={t("header.more")} help={t("header.help.more")} />}>
                  <button
                    {...props}
                    type="button"
                    aria-label={t("header.more")}
                    className={`rounded-lg p-2 transition-all duration-150 cursor-pointer ui-focus ${open ? "bg-primary/10 text-primary" : "text-muted-foreground/60 hover:bg-accent/60 hover:text-foreground"}`}
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </Tooltip>
              )}
            />
          ) : (<>
          <HeaderBtn icon={<BarChart3 className="h-3.5 w-3.5" />} active={statsOpen} onClick={() => togglePanel("stats")} label={statsLabel} tip={<ActionTip name={t("header.stats")} shortcut={statsKey} help={t("header.help.stats")} />} />
          <HeaderBtn icon={<Bookmark className="h-3.5 w-3.5" />} active={bookmarksOpen} onClick={() => togglePanel("bookmarks")} label={bookmarksLabel} tip={<ActionTip name={t("header.bookmarks")} shortcut={bookmarksKey} help={t("header.help.bookmarks")} />} />
          <HeaderBtn icon={<Activity className="h-3.5 w-3.5" />} active={logOpen} onClick={() => togglePanel("calllog")} label={t("header.callLog")} tip={<ActionTip name={t("header.callLog")} help={t("header.help.callLog")} />} />
          <HeaderBtn icon={<Terminal className="h-3.5 w-3.5" />} active={devLogOpen} onClick={() => togglePanel("devlog")} label={devLogLabel} tip={<ActionTip name={t("header.devLog")} shortcut={devLogKey} help={t("header.help.devLog")} />} />
          </>)}
          {stealthAvailable && <HeaderBtn
            icon={stealthMode ? <ScreenShareOff className="h-3.5 w-3.5" /> : <ScreenShare className="h-3.5 w-3.5" />}
            active={stealthMode}
            onClick={() => { toggleStealthMode().catch(() => {}); }}
            label={stealthLabel}
            tip={<ActionTip name={stealthMode ? t("header.stealth.hiddenName") : t("header.stealth.visibleName")} shortcut={stealthKeys} help={stealthMode ? t("header.help.stealthHidden") : t("header.help.stealthVisible")} />}
          />}
          <HeaderBtn
            icon={keepOnTop ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
            active={keepOnTop}
            onClick={toggleKeepOnTop}
            label={keepOnTop ? t("header.keepOnTop.onAria") : t("header.keepOnTop.offAria")}
            tip={<ActionTip name={keepOnTop ? t("header.keepOnTop.onName") : t("header.keepOnTop.offName")} help={keepOnTop ? t("header.help.keepOnTopOn") : t("header.help.keepOnTopOff")} />}
          />
          {!compactHeader && <HeaderBtn icon={<Eye className="h-3.5 w-3.5" />} onClick={cycleOpacity} label={t("header.transparency.aria", { percent: opacityPercent })} tip={<ActionTip name={t("header.transparency.name", { percent: opacityPercent })} help={t("header.help.transparency")} />} />}
          <HeaderBtn id="settings" icon={<Settings className="h-3.5 w-3.5" />} onClick={() => { returnFocusToSettings = true; setCurrentView("settings"); }} label={t("header.settings")} tip={<ActionTip name={t("header.settings")} help={t("header.help.settings")} />} />
          <HeaderBtn icon={<Minus className="h-3.5 w-3.5" />} onClick={handleMinimizeToDashboard} label={minimizeLabel} tip={<ActionTip name={minimizeName} shortcut={backKeys} help={stealthHide ? t("header.help.minimizeStealth") : t("header.help.minimize")} />} />

          {/* Translation controls */}
          <Tooltip content={<ActionTip name={t("header.translate")} help={t("header.help.translate")} />}>
          <button
            onClick={() => setAutoTranslateActive(!autoTranslateActive)}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-all ${
              autoTranslateActive
                ? "bg-primary/10 text-primary ring-1 ring-primary/20"
                : "text-muted-foreground hover:bg-accent"
            }`}
            aria-label={t("header.toggleTranslate")}
            aria-pressed={autoTranslateActive}
          >
            <Globe className="h-3 w-3" aria-hidden="true" />
            {compactHeader ? <span className="sr-only">{t("header.translate")}</span> : t("header.translate")}
          </button>
          </Tooltip>

          {autoTranslateActive && (
            <>
              <div className="flex rounded-md border border-border/30 overflow-hidden">
                <Tooltip content={<ActionTip name={t("header.inline")} help={t("header.help.inline")} />}>
                <button
                  onClick={() => setDisplayMode("inline")}
                  className={`px-2 py-0.5 text-[10px] font-medium transition-all ${
                    displayMode === "inline" ? "bg-primary/15 text-primary" : "text-muted-foreground/50"
                  }`}
                >
                  {t("header.inline")}
                </button>
                </Tooltip>
                <Tooltip content={<ActionTip name={t("header.hover")} help={t("header.help.hover")} />}>
                <button
                  onClick={() => setDisplayMode("hover")}
                  className={`px-2 py-0.5 text-[10px] font-medium border-l border-border/30 transition-all ${
                    displayMode === "hover" ? "bg-primary/15 text-primary" : "text-muted-foreground/50"
                  }`}
                >
                  {t("header.hover")}
                </button>
                </Tooltip>
              </div>
              <Tooltip content={<ActionTip name={t("header.translateAll")} help={t("header.help.translateAll")} />}>
              <button
                onClick={handleTranslateAll}
                disabled={isBatchTranslating}
                className="flex items-center gap-1 rounded-md border border-primary/20 bg-primary/5 px-1.5 py-0.5 text-[10px] font-medium text-primary hover:bg-primary/10 transition-colors disabled:opacity-50 cursor-pointer"
                aria-label={t("header.translateAllAria")}
              >
                {isBatchTranslating ? t("header.translating") : t("header.translateAll")}
              </button>
              </Tooltip>
              <span className="text-[10px] text-muted-foreground/40 flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-success inline-block" />
                {targetLang.toUpperCase()}
              </span>
            </>
          )}

          <Tooltip content={<ActionTip name={t("header.endMeeting")} help={t("header.help.end")} />}>
          <button
            onClick={handleEndMeeting}
            className="ml-1.5 flex items-center gap-1.5 rounded-lg bg-destructive/10 border border-destructive/20 px-3 py-1.5 text-xs font-semibold text-destructive transition-all duration-150 hover:bg-destructive/20 hover:border-destructive/30 hover:shadow-sm hover:shadow-destructive/10 cursor-pointer"
            aria-label={t("header.endMeeting")}
          >
            <Square className="h-3 w-3 fill-current" aria-hidden="true" />
            {t("header.end")}
          </button>
          </Tooltip>
        </div>
      </div>

      {/* ═══ MAIN: the dock ═══ */}
      <div className="relative flex-1 min-h-0">
        <div className="absolute inset-0">
          <Dock
            panels={panels}
            state={dock}
            dispatch={dockDispatch}
            windowOpacity={overlayOpacity}
            renderTabExtra={(p) => (p === "transcript" && shortTranscript ? <TranscriptTabMeters /> : null)}
          />
        </div>
      </div>

      <OpacityLevelIndicator level={overlayOpacity} shownAt={levelShownAt} />

      {/* Bookmark toast (manages its own visibility) */}
      <BookmarkToast />

      {/* ═══ FOOTER: Service Status ═══ */}
      <div className="border-t border-border/20">
        <ServiceStatusBar compact />
      </div>
    </div>
  );
}

/**
 * The meeting clock: the one thing that ticks every second. It subscribes to the
 * elapsed time itself, so only this text node updates (the window does not re-render).
 */
function ElapsedClock() {
  const elapsedMs = useMeetingStore((s) => s.elapsedMs);
  return (
    <span className="text-xs text-muted-foreground/60 tabular-nums font-medium">
      {elapsedMs > 0 ? formatDuration(elapsedMs) : "00:00"}
    </span>
  );
}

// ── Header Button ──
// `label` is the accessible name; `tip` is the hover help (name, key, what it does).
function HeaderBtn({ icon, active, onClick, label, tip, id }: { icon: React.ReactNode; active?: boolean; onClick: () => void; label: string; tip: React.ReactNode; id?: string }) {
  return (
    <Tooltip content={tip}>
      <button
        onClick={onClick}
        className={`rounded-lg p-2 transition-all duration-150 cursor-pointer ui-focus ${
          active ? "bg-primary/10 text-primary" : "text-muted-foreground/60 hover:bg-accent/60 hover:text-foreground"
        }`}
        aria-label={label}
        aria-pressed={active}
        data-header-btn={id}
      >
        {icon}
      </button>
    </Tooltip>
  );
}
