import { Tooltip } from "../ui/Tooltip";
import { useT } from "../i18n";
import { actionDisplayName } from "../lib/actionNames";
import { ActionTip } from "./ActionTip";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStreamStore } from "../stores/streamStore";
import { useAIActionsStore } from "../stores/aiActionsStore";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { cancelGeneration, readScreenText } from "../lib/ipc";
import { backendTextNow, isBackendCode } from "../lib/backendMessage";
import { screenCaptureSupported } from "../lib/shortcutLabel";
import { runYourAction, useAutoAnswerRunning } from "../lib/autoAnswer";
import { AskImageChips, askPlaceholder, useAskImages } from "./AskImages";
import { imageRefusal } from "../lib/imageAttachments";
import { SCREENSHOT_EVENT, takePendingScreenshots } from "../lib/screenCapture";
import { sendAsk } from "./sendAsk";
import { DEFAULT_CONTEXT_SCOPE, scopeHint } from "../lib/contextScope";
import { showToast } from "../stores/toastStore";
import { ContextScopePicker } from "./ContextScopePicker";
import { SourcePills } from "../sources/SourcePills";
import type { IntelligenceMode } from "../lib/types";
import { modeHotkey } from "../lib/hotkeys";
import { askAboutSelection, SELECTION_MODES } from "../lib/transcriptSelection";
import { useTranscriptStore } from "../stores/transcriptStore";
import {
  Loader2,
  ScanText,
  ScanSearch,
  Sparkles,
  MessageSquare,
  Scissors,
  CornerUpRight,
  ListChecks,
  HelpCircle,
  Wand2,
  Send,
  X,
} from "lucide-react";

// Icon mapping for built-in modes
export const MODE_ICONS: Record<string, typeof Sparkles> = {
  Assist: Sparkles,
  WhatToSay: MessageSquare,
  Shorten: Scissors,
  FollowUp: CornerUpRight,
  Recap: ListChecks,
  AskQuestion: HelpCircle,
};

// Ordered built-in modes — AskQuestion now included
const BUILT_IN_ORDER = ["Assist", "WhatToSay", "Shorten", "FollowUp", "Recap", "AskQuestion"];
const SCREEN_CHECK_INTERVAL_MS = 3_000;
const SCREEN_CHECK_DURATION_MS = 45_000;
const SCREEN_FAILURE = /\b(?:AssertionError|stack trace|compilation failed|compile error|runtime error|cannot find symbol|incompatible types|arrays first differed|[1-9]\d*\s+tests?\s+failed|tests?:\s*[1-9]\d*\s+failed)\b|^\s*FAILED\s+\S+|expected\s*[:<][^\n]*(?:\n.{0,80})?(?:but was|actual)\s*[:<]|ошибка компиляции|ошибка выполнения|тесты не пройдены/im;

export function ModeButtons() {
  const t = useT("overlay");
  const currentMode = useStreamStore((s) => s.currentMode);
  const streaming = useStreamStore((s) => s.isStreaming);
  // A clicked action awaiting its start counts as running.
  const sending = useStreamStore((s) => s.phase === "sending");
  const isStreaming = streaming || sending;
  // An automatic answer gives way to what you ask for; an answer you asked for doesn't.
  const autoRunning = useAutoAnswerRunning();
  const locked = isStreaming && !autoRunning;
  const contextScope = useConfigStore((s) => s.contextScope ?? DEFAULT_CONTEXT_SCOPE);
  const actions = useAIActionsStore((s) => s.configs.actions);
  const hotkeys = useConfigStore((s) => s.hotkeys);
  const [askInputText, setAskInputText] = useState("");
  const [readingScreen, setReadingScreen] = useState(false);
  const [askInputVisible, setAskInputVisible] = useState(false);

  // The Ask hotkey (Settings > Hotkeys) fires this event to toggle the ask input
  useEffect(() => {
    // With transcript lines picked, the Ask key opens the box of the selection bar instead.
    const handler = () => {
      if (useTranscriptStore.getState().selectedSegmentIds.length > 0) return;
      setAskInputVisible((v) => !v);
    };
    window.addEventListener("nexq:toggle-ask-input", handler);
    return () => window.removeEventListener("nexq:toggle-ask-input", handler);
  }, []);

  // Build ordered list: built-in modes first (in order), then custom actions
  const visibleModes = useMemo(() => {
    const result: { mode: string; label: string; shortcut: string; icon: typeof Sparkles; isCustom: boolean }[] = [];

    // Add built-in modes in order
    for (const modeKey of BUILT_IN_ORDER) {
      const cfg = actions[modeKey];
      if (cfg && cfg.visible) {
        result.push({
          mode: cfg.mode,
          label: actionDisplayName(cfg, t),
          shortcut: modeHotkey(modeKey as IntelligenceMode, hotkeys),
          icon: MODE_ICONS[modeKey] || Wand2,
          isCustom: false,
        });
      }
    }

    // Add custom actions
    for (const cfg of Object.values(actions)) {
      if (!cfg.isBuiltIn && cfg.visible) {
        result.push({
          mode: cfg.mode,
          label: actionDisplayName(cfg, t),
          shortcut: "",
          icon: Wand2,
          isCustom: true,
        });
      }
    }

    return result;
  }, [actions, hotkeys, t]);

  const handleClick = useCallback(
    (mode: string) => {
      if (isStreaming) {
        if (streaming && currentMode === mode) {
          cancelGeneration().catch(() => showToast(t("modeButtons.cancelFailed"), "error"));
          return;
        }
        if (locked) return;
      }
      // AskQuestion mode: toggle ask input instead of direct generation
      if (mode === "AskQuestion") {
        setAskInputVisible((v) => !v);
        return;
      }
      // Picked transcript lines are the subject, like when the action's key is pressed.
      if ((SELECTION_MODES as readonly string[]).includes(mode) && askAboutSelection(mode)) return;
      runYourAction(mode).catch((err) => showToast(err instanceof Error ? err.message : t("modeButtons.generateFailed"), "error"));
    },
    [isStreaming, locked, streaming, currentMode, t]
  );

  const {
    images: askImages,
    sending: askSending,
    setSending: setAskSending,
    canAttach: canAttachImage,
    note: askImageNote,
    announcement: askAnnouncement,
    onPaste: onAskPaste,
    attach: attachAskImages,
    remove: removeAskImage,
    removeSent: removeSentImages,
    clear: clearAskImages,
  } = useAskImages();

  // The overlay stays mounted between meetings: each meeting starts with an
  // empty Ask box (no leftover text or screenshots from the last one).
  const meetingId = useMeetingStore((s) => s.activeMeeting?.id ?? "");
  const [watchedMeeting, setWatchedMeeting] = useState("");
  const watchingScreen = !!meetingId && watchedMeeting === meetingId;
  const previousScreenAnswer = useRef("");
  const screenWatchDeadline = useRef(0);
  useEffect(() => {
    if (!askInputVisible || locked) setWatchedMeeting("");
  }, [askInputVisible, locked]);
  useEffect(() => {
    setAskInputText("");
    setAskInputVisible(false);
    clearAskImages();
    setWatchedMeeting("");
  }, [meetingId, clearAskImages]);

  const appendScreenText = useCallback((text: string) => {
    setAskInputText((draft) => [draft, text].filter(Boolean).join("\n\n").slice(0, 8000));
    setAskInputVisible(true);
  }, []);

  useEffect(() => {
    if (!watchingScreen) return;
    const deadlineAt = screenWatchDeadline.current;
    let active = true;
    let pending = false;
    const timer = setInterval(async () => {
      if (pending || Date.now() >= deadlineAt) return;
      pending = true;
      try {
        const text = await readScreenText();
        if (active && Date.now() < deadlineAt && screenWatchDeadline.current === deadlineAt
          && useMeetingStore.getState().activeMeeting?.id === meetingId && SCREEN_FAILURE.test(text)) {
          const previous = previousScreenAnswer.current;
          appendScreenText([
            t("modeButtons.repairScreenQuestion"),
            text.slice(0, 5_800),
            previous && t("modeButtons.previousScreenAnswer", { answer: previous }),
          ].filter(Boolean).join("\n\n"));
          setWatchedMeeting("");
        }
      } catch (error) {
        if (active && screenWatchDeadline.current === deadlineAt
          && useMeetingStore.getState().activeMeeting?.id === meetingId
          && !isBackendCode(error, "screen.noText") && !isBackendCode(error, "app.busy")) {
          setWatchedMeeting("");
          showToast(backendTextNow(error, t("modeButtons.screenTextFailed")), "error");
        }
      } finally {
        pending = false;
      }
    }, SCREEN_CHECK_INTERVAL_MS);
    const deadline = setTimeout(() => setWatchedMeeting(""), Math.max(0, deadlineAt - Date.now()));
    return () => {
      active = false;
      clearInterval(timer);
      clearTimeout(deadline);
    };
  }, [appendScreenText, meetingId, t, watchingScreen]);

  // The capture shortcut: open the Ask box with the screenshot attached, the
  // same way a paste would, and put the cursor in it (also when it was already
  // open). Also takes one that arrived before this mounted.
  const askInputRef = useRef<HTMLTextAreaElement>(null);
  const [focusAsk, setFocusAsk] = useState(0);
  const wantsFocus = useRef(false);
  // The user's own answer is running: the Ask box stays hidden until it ends.
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  useEffect(() => {
    const take = (e?: Event) => {
      const files = takePendingScreenshots();
      if (files.length === 0) return;
      e?.preventDefault(); // taken: nobody else needs to make room for it
      setAskInputVisible(true);
      // A refused screenshot (no free slot, wrong provider) is explained by the
      // attach itself; only an accepted one is announced.
      const accepted = attachAskImages(files);
      if (accepted && lockedRef.current) showToast(t("modeButtons.screenshotQueued"), "info");
      wantsFocus.current = true;
      setFocusAsk((n) => n + 1);
    };
    take();
    window.addEventListener(SCREENSHOT_EVENT, take);
    return () => window.removeEventListener(SCREENSHOT_EVENT, take);
  }, [attachAskImages, t]);
  useEffect(() => {
    // Waits for the Ask box to exist (it is hidden while an answer runs).
    if (wantsFocus.current && askInputRef.current) {
      askInputRef.current.focus();
      wantsFocus.current = false;
    }
  }, [focusAsk, locked, askInputVisible]);

  const handleAskSubmit = useCallback(() => {
    if (locked) return;
    // A screenshot taken while this request is on its way is not part of it.
    const carried = askSending ? [] : askImages;
    // The model may have changed since the image was attached: say so before sending, not after.
    const refusal = carried.length > 0 ? imageRefusal(useConfigStore.getState()) : null;
    if (refusal) {
      showToast(refusal, "warning");
      return;
    }
    const sent = sendAsk({
      typed: askInputText,
      images: carried,
      fallbackError: t("modeButtons.sendFailed"),
      onSending: setAskSending,
      onSent: () => removeSentImages(carried),
      // A failed send keeps the typed text and the images, to send again.
      onFailed: (typed) => setAskInputText((current) => current || typed),
    });
    if (!sent) return;
    setAskInputText("");
    setAskInputVisible(false);
  }, [askInputText, askImages, askSending, locked, removeSentImages, setAskSending, t]);

  async function addScreenText() {
    if (!meetingId || readingScreen) return;
    setReadingScreen(true);
    try {
      const text = await readScreenText();
      if (useMeetingStore.getState().activeMeeting?.id !== meetingId) return;
      appendScreenText(text);
      wantsFocus.current = true;
      setFocusAsk((n) => n + 1);
    } catch (error) {
      if (useMeetingStore.getState().activeMeeting?.id === meetingId) {
        showToast(backendTextNow(error, t("modeButtons.screenTextFailed")), "error");
      }
    } finally {
      setReadingScreen(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-0.5">
        {visibleModes.map(({ mode, label, shortcut, icon: Icon, isCustom }) => {
          const isActive = currentMode === mode && isStreaming;
          const isAskActive = mode === "AskQuestion" && askInputVisible && !isStreaming;
          const hint = scopeHint(contextScope, label);
          const name = hint ? `${label} · ${hint}` : label;
          const help = isActive
            ? t("modeButtons.help.stop")
            : isCustom
              ? t("modeButtons.help.custom")
              : t(`modeButtons.help.${mode}`, { defaultValue: t("modeButtons.help.custom") });
          return (
            <Tooltip key={mode} content={<ActionTip name={name} shortcut={shortcut} help={help} />}>
            <button
              onClick={() => handleClick(mode)}
              disabled={locked && !isActive}
              aria-label={shortcut ? `${name} (${shortcut})` : name}
              aria-pressed={isActive || isAskActive}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-meta font-medium transition-all duration-150 cursor-pointer ${
                isActive
                  ? "bg-primary/20 text-primary ring-1 ring-primary/30 shadow-sm shadow-primary/10"
                  : isAskActive
                    ? "bg-info/10 text-info ring-1 ring-info/20 shadow-sm shadow-info/10"
                    : isCustom
                      ? "text-warning/60 hover:bg-warning/10 hover:text-warning border border-warning/10"
                      : "text-muted-foreground/60 hover:bg-accent/50 hover:text-foreground"
              } ${locked && !isActive ? "opacity-40 cursor-not-allowed" : ""}`}
            >
              {isActive ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Icon className="h-3 w-3" aria-hidden="true" />}
              <span>{label}</span>
            </button>
            </Tooltip>
          );
        })}
        <ContextScopePicker />
        <SourcePills scope="live" />
      </div>

      {/* Inline Ask input */}
      {askInputVisible && !locked && (
        <div
          className="flex flex-col gap-1 rounded-lg border border-info/20 bg-info/5 px-2 py-1 slide-down-enter"
          // Keys pressed on the thumbnails' remove buttons (Space, digits) must not
          // reach the meeting shortcuts; Escape closes the box from anywhere in it.
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              e.preventDefault();
              setAskInputVisible(false);
            }
          }}
        >
          <AskImageChips images={askSending ? [] : askImages} onRemove={removeAskImage} announcement={askAnnouncement} note={askImageNote} />
          <div className="flex items-center gap-1.5">
          <textarea
            ref={askInputRef}
            rows={askInputText.includes("\n") ? 4 : 1}
            value={askInputText}
            onChange={(e) => setAskInputText(e.target.value)}
            onPaste={onAskPaste}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); handleAskSubmit(); }
              if (e.key === "Escape") { e.preventDefault(); setAskInputVisible(false); }
            }}
            placeholder={askPlaceholder(canAttachImage)}
            aria-label={t("modeButtons.ask")}
            autoFocus
            maxLength={8000}
            className="flex-1 min-w-0 resize-none bg-transparent text-xs text-foreground/90 placeholder:text-muted-foreground/50 outline-none"
          />
          {meetingId && screenCaptureSupported() && (
            <Tooltip content={t("modeButtons.readScreenText")}>
              <button type="button" onClick={() => void addScreenText()} disabled={readingScreen || watchingScreen}
                aria-label={t("modeButtons.readScreenText")} className="rounded-md p-1 text-info/60 hover:bg-info/10 disabled:opacity-30">
                {readingScreen ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <ScanText className="h-3 w-3" aria-hidden="true" />}
              </button>
            </Tooltip>
          )}
          {meetingId && screenCaptureSupported() && (
            <Tooltip content={t("modeButtons.watchScreenHelp")}>
              <button type="button" onClick={() => {
                if (!watchingScreen) {
                  const { currentMode, currentContent, isStreaming } = useStreamStore.getState();
                  previousScreenAnswer.current = !isStreaming && currentMode === "AskQuestion" ? currentContent.slice(0, 1_800) : "";
                }
                screenWatchDeadline.current = watchingScreen ? 0 : Date.now() + SCREEN_CHECK_DURATION_MS;
                setWatchedMeeting(watchingScreen ? "" : meetingId);
              }}
                aria-label={t("modeButtons.watchScreen")} aria-pressed={watchingScreen} disabled={readingScreen}
                className="rounded-md p-1 text-info/60 hover:bg-info/10 aria-pressed:bg-info/20 aria-pressed:text-info disabled:opacity-30">
                <ScanSearch className="h-3 w-3" aria-hidden="true" />
              </button>
            </Tooltip>
          )}
          <Tooltip content={<ActionTip name={t("modeButtons.send")} shortcut="Enter" help={t("modeButtons.help.send")} />}>
            <button
              onClick={handleAskSubmit}
              disabled={!askInputText.trim() && (askImages.length === 0 || askSending)}
              className="rounded-md p-1 text-info/60 hover:bg-info/10 hover:text-info disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              aria-label={t("modeButtons.send")}
            >
              <Send className="h-3 w-3" aria-hidden="true" />
            </button>
          </Tooltip>
          <Tooltip content={<ActionTip name={t("modeButtons.close")} shortcut="Esc" help={t("modeButtons.help.close")} />}>
            <button
              onClick={() => setAskInputVisible(false)}
              className="rounded-md p-1 text-muted-foreground/60 hover:bg-accent hover:text-muted-foreground transition-colors"
              aria-label={t("modeButtons.close")}
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </Tooltip>
          </div>
        </div>
      )}
    </div>
  );
}
