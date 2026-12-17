import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import type { Meeting, MeetingBookmark, RecordingInfo, RetranscribeInfo, SpeakersFound, TranscriptSegment, TranscriptVersion, TranslationResult } from "../../lib/types";
import { getMeeting, getRecordingInfo, getAllMeetingTranslations, translateSegments, startPastMeetingSession, closePastMeetingSession, cancelGeneration, listTranscriptVersions, getRetranscribeInfo } from "../../lib/ipc";
import { withSpeakerName } from "../../lib/speakerLabels";
import { showToast } from "../../stores/toastStore";
import { onTranscriptFinal, onRecordingReady, onTranslationResult, onTranslationError, onMeetingTitleChanged, onJobProgress, onMeetingSpeakersUpdated, onSpeakersFound, onTranscriptVersionsChanged } from "../../lib/events";
import { useMeetingStore } from "../../stores/meetingStore";
import { useTranslationStore } from "../../stores/translationStore";
import { useConfigStore } from "../../stores/configStore";
import { useMeetingStats } from "../../hooks/useMeetingStats";
import { useTranscriptSearch } from "../../hooks/useTranscriptSearch";
import { useSummaryGeneration } from "../../hooks/useSummaryGeneration";
import { useSummaryStatus, useSummaryStatusStore } from "../../stores/summaryStatusStore";
import { cancelBackgroundSummary } from "../../lib/autoSummary";
import { useMeetingAiPrivate } from "../../lib/meetingPrivacy";
import { aiSend, translationSend, type PrivateSend } from "../../lib/privateSend";
import { usePrivateExportStore } from "../../stores/privateExportStore";
import { useTranscriptEditing } from "../../hooks/useTranscriptEditing";
import { useActionItemsExtraction } from "../../hooks/useActionItemsExtraction";
import { useBookmarkSuggestions } from "../../hooks/useBookmarkSuggestions";
import { useMeetingChat, answeredExchanges, type AskOptions } from "../../hooks/useMeetingChat";
import { useMeetingExternalUpdates } from "../../hooks/useMeetingExternalUpdates";
import { useAudioKeyboardShortcuts } from "../../hooks/useAudioKeyboardShortcuts";
import { exportMeetingAsMarkdown } from "../../lib/export";
import { mergeConsecutiveSegments } from "../../lib/mergeSegments";
import { mergeLineSpeakers } from "../../lib/mergeLineSpeakers";
import { useDemoStore } from "../../demo/demoStore";
import { useTranscriptStore } from "../../stores/transcriptStore";
import { useBookmarkStore } from "../../stores/bookmarkStore";
import { useActionItemStore } from "../../stores/actionItemStore";
import { useSpeakerStore } from "../../stores/speakerStore";
import { MeetingHeader } from "./MeetingHeader";
import { rawIndexAtMs } from "./momentIndex";
import { MeetingTabBar, type MeetingTab } from "./MeetingTabBar";
import { TranscriptView } from "./TranscriptView";
import { RetentionNote } from "./RetentionNote";
import { TranscriptEditBar, StaleSummaryBanner } from "./TranscriptEditBar";
import { VersionsPanel } from "./VersionsPanel";
import { CompareVersions } from "./CompareVersions";
import { RetranscribeDialog } from "./RetranscribeDialog";
import { ConfirmDialog } from "../../ui";
import i18n, { useT } from "../../i18n";
import { SummaryView } from "./SummaryView";
import { AIInteractionLog } from "./AIInteractionLog";
import { SpeakersTab } from "./SpeakersTab";
import { RecognizeReviewDialog } from "./RecognizeReviewDialog";
import { ActionItemsTab } from "./ActionItemsTab";
import { BookmarksTab } from "./BookmarksTab";
import { AskMeetingTab } from "./AskMeetingTab";
import { NotesTab } from "./NotesTab";
import { segmentAt } from "../../live-notes/jump";
import { AudioPlayer, AudioPlayerSkeleton } from "../../components/AudioPlayer";
import { Loader2 } from "lucide-react";
import { recognizePeopleIn } from "../../lib/recognizePeople";
import { useRecognizeStore } from "../../stores/recognizeStore";
import { isCliAgent } from "../../lib/cliAgents";
import { renameFromTranscript } from "./speakerRename";

const NO_LINES: TranscriptSegment[] = [];

interface MeetingDetailsProps {
  meetingId: string;
  onBack: () => void;
}

export function MeetingDetails({ meetingId, onBack }: MeetingDetailsProps) {
  const t = useT("meeting");
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<MeetingTab>("transcript");
  const [expandedInteraction, setExpandedInteraction] = useState<string | null>(null);
  const [scrollToSegmentIndex, setScrollToSegmentIndex] = useState<number | null>(null);
  const [recordingInfo, setRecordingInfo] = useState<RecordingInfo | null>(null);
  const [recordingProcessing, setRecordingProcessing] = useState(false);

  // Translation state for post-meeting view
  const [translations, setTranslations] = useState<Map<string, TranslationResult>>(new Map());
  const [translatingSegments, setTranslatingSegments] = useState<Set<string>>(new Set());
  const [translationsVisible, setTranslationsVisible] = useState(true);
  const [retranslating, setRetranslating] = useState(false);

  // Translation store selectors
  const displayMode = useTranslationStore((s) => s.displayMode);
  const setDisplayMode = useTranslationStore((s) => s.setDisplayMode);
  const currentTargetLang = useTranslationStore((s) => s.targetLang);
  const autoTranslateEnabled = useTranslationStore((s) => s.autoTranslateEnabled);
  const showPostMeetingTranslation = useConfigStore((s) => s.showPostMeetingTranslation);

  // Demo mode — build Meeting from Zustand stores instead of IPC
  const isDemoActive = useDemoStore((s) => s.isDemoActive);

  // Build a Meeting from demo stores (reads current state at call time)
  const buildDemoMeeting = useCallback((): Meeting | null => {
    const { recentMeetings } = useMeetingStore.getState();
    const summary = recentMeetings.find((m) => m.id === meetingId);
    if (!summary) return null;
    return {
      id: summary.id,
      title: summary.title,
      start_time: summary.start_time,
      end_time: summary.end_time ?? null,
      duration_seconds: summary.duration_seconds ?? null,
      transcript: useTranscriptStore.getState().segments,
      ai_interactions: [],
      summary: null,
      config_snapshot: null,
      audio_mode: summary.audio_mode,
      ai_scenario: summary.ai_scenario,
      speakers: useSpeakerStore.getState().getAllSpeakers(),
      bookmarks: useBookmarkStore.getState().bookmarks,
      action_items: useActionItemStore.getState().items,
    };
  }, [meetingId]);

  const loadMeeting = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (isDemoActive) {
      const demoMeeting = buildDemoMeeting();
      if (demoMeeting) {
        setMeeting(demoMeeting);
      } else {
        setError(i18n.t("meeting:container.demoNotFound"));
      }
      setLoading(false);
      return;
    }

    try {
      const data = await getMeeting(meetingId);
      setMeeting(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : i18n.t("meeting:container.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [meetingId, isDemoActive, buildDemoMeeting]);

  useEffect(() => { loadMeeting(); }, [loadMeeting]);

  // In demo mode, keep meeting data in sync with stores as they update
  const demoSegments = useTranscriptStore((s) => isDemoActive ? s.segments : null);
  const demoBookmarks = useBookmarkStore((s) => isDemoActive ? s.bookmarks : null);
  const demoActionItems = useActionItemStore((s) => isDemoActive ? s.items : null);

  useEffect(() => {
    if (!isDemoActive) return;
    const updated = buildDemoMeeting();
    if (updated) setMeeting(updated);
  }, [isDemoActive, buildDemoMeeting, demoSegments, demoBookmarks, demoActionItems]);

  // Live transcript subscription
  const activeMeetingId = useMeetingStore((s) => s.activeMeeting?.id);
  const isActiveMeeting = activeMeetingId === meetingId;

  // Claude CLI: keep a warm session holding this meeting's transcript and
  // summary while the view is open; closed on leaving. The running meeting
  // uses its live session instead.
  const llmProvider = useConfigStore((s) => s.llmProvider);
  // True while this view's summary / action items / bookmark generation runs.
  const aiBusyRef = useRef(false);
  useEffect(() => {
    if (isDemoActive || isActiveMeeting || !isCliAgent(llmProvider)) return;
    startPastMeetingSession(meetingId).catch((err) =>
      console.warn("[MeetingDetails] Claude session did not start:", err)
    );
    return () => {
      // Stop this view's answer first: closing the session would cut it off.
      if (aiBusyRef.current) cancelGeneration().catch(() => {});
      closePastMeetingSession(meetingId).catch(() => {});
    };
  }, [meetingId, isActiveMeeting, isDemoActive, llmProvider]);

  useEffect(() => {
    if (!isActiveMeeting) return;
    const unlistenPromise = onTranscriptFinal((event) => {
      setMeeting((prev) => {
        if (!prev) return prev;
        return { ...prev, transcript: [...prev.transcript, event.segment] };
      });
    });
    return () => { unlistenPromise.then((unlisten) => unlisten()); };
  }, [isActiveMeeting]);

  // Load recording info when meeting loads (waveform_data is included in the response)
  useEffect(() => {
    if (!meeting?.id || isDemoActive) return;
    getRecordingInfo(meeting.id).then((info) => {
      if (info) {
        setRecordingInfo(info);
      }
    }).catch(() => { /* no recording for this meeting */ });
  }, [meeting?.id, isDemoActive]);

  // Listen for recording_ready event (fires when post-meeting processing completes)
  useEffect(() => {
    const unlisten = onRecordingReady((data) => {
      if (data.meeting_id === meeting?.id) {
        setRecordingProcessing(false);
        getRecordingInfo(meeting.id).then((info) => {
          if (info) {
            setRecordingInfo(info);
          }
        });
      }
    });
    return () => { unlisten.then((fn) => fn()); };
  }, [meeting?.id]);

  // Load all translations for this meeting
  useEffect(() => {
    if (!meetingId || isDemoActive) return;
    getAllMeetingTranslations(meetingId).then((results) => {
      const map = new Map<string, TranslationResult>();
      // Results are ordered by created_at DESC — first match per segment wins
      for (const r of results) {
        if (r.segment_id && !map.has(r.segment_id)) {
          map.set(r.segment_id, r);
        }
      }
      // Second pass: override with currentTargetLang matches
      for (const r of results) {
        if (r.segment_id && r.target_lang === currentTargetLang) {
          map.set(r.segment_id, r);
        }
      }
      setTranslations(map);
    }).catch((err) => {
      console.error("[MeetingDetails] Failed to load translations:", err);
    });
  }, [meetingId, currentTargetLang]);

  // Listen for new translation results (from on-demand translating)
  useEffect(() => {
    const unlistenResult = onTranslationResult((result) => {
      if (result.segment_id) {
        setTranslations((prev) => {
          const next = new Map(prev);
          next.set(result.segment_id!, result);
          return next;
        });
        setTranslatingSegments((prev) => {
          const next = new Set(prev);
          next.delete(result.segment_id!);
          return next;
        });
      }
    });
    const unlistenError = onTranslationError((error) => {
      if (error.segment_id) {
        setTranslatingSegments((prev) => {
          const next = new Set(prev);
          next.delete(error.segment_id!);
          return next;
        });
      }
      setRetranslating(false);
    });
    return () => {
      unlistenResult.then((fn) => fn());
      unlistenError.then((fn) => fn());
    };
  }, []);

  // Audio keyboard shortcuts (Space, Arrow keys, [ ])
  useAudioKeyboardShortcuts();

  // Hooks
  const stats = useMeetingStats(meeting);
  const search = useTranscriptSearch(meeting?.transcript ?? []);

  // Editing the saved transcript (never the original), and the versions of it. Saved meetings only.
  const canEditTranscript = !isDemoActive && !isActiveMeeting;
  const setTranscript = useCallback((update: (lines: TranscriptSegment[]) => TranscriptSegment[]) => {
    setMeeting((prev) => (prev ? { ...prev, transcript: update(prev.transcript) } : prev));
  }, []);
  const editing = useTranscriptEditing({
    meetingId,
    transcript: meeting?.transcript ?? NO_LINES,
    setTranscript,
    enabled: canEditTranscript,
    active: activeTab === "transcript",
    speakers: meeting?.speakers,
  });
  const [versions, setVersions] = useState<TranscriptVersion[]>([]);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [compare, setCompare] = useState<{ left: string | null; right: string | null } | null>(null);
  const [retranscribeOpen, setRetranscribeOpen] = useState(false);
  const [retranscribeInfo, setRetranscribeInfo] = useState<RetranscribeInfo | null>(null);
  const [offerSummary, setOfferSummary] = useState<TranscriptVersion | null>(null);

  const refreshVersions = useCallback(() => {
    if (!canEditTranscript) return;
    listTranscriptVersions(meetingId).then(setVersions).catch(() => setVersions([]));
    getRetranscribeInfo(meetingId).then(setRetranscribeInfo).catch(() => setRetranscribeInfo(null));
  }, [meetingId, canEditTranscript]);
  useEffect(() => {
    setVersions([]);
    setRetranscribeInfo(null);
    refreshVersions();
  }, [refreshVersions]);

  // The versions changed behind this screen (a review merged speakers in every version, or another window made one).
  useEffect(() => {
    if (!canEditTranscript) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    onTranscriptVersionsChanged((e) => {
      if (e.meeting_id && e.meeting_id !== meetingId) return;
      refreshVersions();
    })
      .then((fn) => { if (cancelled) fn(); else unlisten = fn; })
      .catch(() => {});
    return () => { cancelled = true; unlisten?.(); };
  }, [meetingId, canEditTranscript, refreshVersions]);

  // A transcript made again finished, or its job changed: the list looks again.
  useEffect(() => {
    if (!canEditTranscript) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    onJobProgress((job) => {
      if (job.kind !== "retranscribe" || job.meeting_id !== meetingId) return;
      if (job.status === "done") {
        refreshVersions();
      } else {
        // Started, failed, cancelled or removed: whether "Transcribe again" is on has changed.
        getRetranscribeInfo(meetingId).then(setRetranscribeInfo).catch(() => {});
      }
    })
      .then((fn) => { if (cancelled) fn(); else unlisten = fn; })
      .catch(() => {});
    return () => { cancelled = true; unlisten?.(); };
  }, [meetingId, canEditTranscript, refreshVersions]);

  // "Find speakers" made a new transcript: the list of versions looks again, and when it is the one in use the
  // meeting is read again (the Speakers tab starts over from the new lines).
  const [speakersRev, setSpeakersRev] = useState(0);
  const reviewOpen = useRecognizeStore((s) => s.reviewFor === meetingId);
  const recognizeChanged = useRecognizeStore((s) => s.changed);
  // The review was saved or taken back: the names (and merged speakers) are read again from the meeting.
  const seenChange = useRef(recognizeChanged?.rev ?? 0);
  useEffect(() => {
    if (!recognizeChanged || recognizeChanged.rev === seenChange.current) return;
    seenChange.current = recognizeChanged.rev;
    if (recognizeChanged.meetingId !== meetingId || isDemoActive) return;
    getMeeting(meetingId)
      .then((data) => {
        setMeeting(data);
        setSpeakersRev((n) => n + 1);
      })
      .catch((err) => console.error("[MeetingDetails] could not read the meeting after the review:", err));
  }, [recognizeChanged, meetingId, isDemoActive]);
  // Leaving the meeting closes its review (the toast offers it again).
  useEffect(() => () => useRecognizeStore.getState().closeReview(meetingId), [meetingId]);
  const handleSpeakersFound = useCallback((found: SpeakersFound) => {
    refreshVersions();
    if (!found.active) return;
    getMeeting(meetingId)
      .then((data) => {
        setMeeting(data);
        setSpeakersRev((n) => n + 1);
        editing.refreshStatus();
      })
      .catch((err) => console.error("[MeetingDetails] could not read the meeting after finding speakers:", err));
  }, [meetingId, refreshVersions, editing]);

  // Whatever tab is open (also when the job started by itself after an import): a new transcript is read.
  useEffect(() => {
    if (isDemoActive) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    onSpeakersFound((found) => {
      if (found.meeting_id === meetingId && found.kind === "new_version") handleSpeakersFound(found);
    })
      .then((fn) => { if (cancelled) fn(); else unlisten = fn; })
      .catch(() => {});
    return () => { cancelled = true; unlisten?.(); };
  }, [meetingId, isDemoActive, handleSpeakersFound]);

  // Another transcript is in use: the meeting is read again, and the summary may be written anew.
  const handleSwitched = useCallback(async (version: TranscriptVersion) => {
    try {
      const data = await getMeeting(meetingId);
      setMeeting(data);
    } catch (err) {
      console.error("[MeetingDetails] could not read the meeting after switching transcripts:", err);
    }
    editing.refreshStatus();
    setVersionsOpen(false);
    setOfferSummary(version);
  }, [meetingId, editing]);

  const summaryGeneration = useSummaryGeneration(meeting, (summary) => {
    setMeeting((prev) => (prev ? { ...prev, summary } : prev));
    editing.refreshStatus();
  });
  // A meeting kept out of AI is never sent to a model or a cloud service on its own: each button asks first,
  // naming where it goes. `send` null: what the button does stays on this PC, so nothing is asked.
  const aiPrivate = useMeetingAiPrivate(meeting);
  const [askPrivate, setAskPrivate] = useState<{ run: () => void; send: PrivateSend; declined?: () => void } | null>(null);
  const askFirst = useCallback(
    (run: () => void, send: PrivateSend | null = aiSend(llmProvider), declined?: () => void) => {
      if (aiPrivate && send) setAskPrivate({ run, send, declined });
      else run();
    },
    [aiPrivate, llmProvider],
  );
  const translationProvider = useTranslationStore((s) => s.provider);
  // A private meeting saved into a library folder the AI chats read (asked by the export code).
  const exportAsk = usePrivateExportStore((s) => s.pending);
  const answerExport = usePrivateExportStore((s) => s.answer);
  const actionExtraction = useActionItemsExtraction(meeting, (items) => {
    setMeeting((prev) => (prev ? { ...prev, action_items: items } : prev));
  });
  const bookmarkSuggestions = useBookmarkSuggestions(meeting, (newBookmark) => {
    setMeeting((prev) =>
      prev
        ? { ...prev, bookmarks: [...(prev.bookmarks ?? []), newBookmark] }
        : prev,
    );
  });
  const guardedSummary = useMemo(() => ({ ...summaryGeneration, generate: async () => askFirst(() => void summaryGeneration.generate(aiPrivate ? { confirmPrivate: true } : undefined)) }), [summaryGeneration, askFirst, aiPrivate]);
  // A summary NexQ writes without this view (after the meeting, or from the meeting's menu): shown here as
  // being written, or as the normal error state with Try again when it failed. Nothing retries by itself.
  const outside = useSummaryStatus(meetingId);
  const summaryView = useMemo(() => {
    if (meeting?.summary || guardedSummary.isGenerating || guardedSummary.error) return guardedSummary;
    if (outside.writing) return { ...guardedSummary, isGenerating: true, streamedContent: "", cancel: () => cancelBackgroundSummary(meetingId) };
    if (outside.failure) {
      return {
        ...guardedSummary,
        error: i18n.t("meeting:summary.autoFailed", { reason: outside.failure }),
        generate: async () => {
          useSummaryStatusStore.getState().clearFailure(meetingId);
          await guardedSummary.generate();
        },
      };
    }
    return guardedSummary;
  }, [meeting?.summary, guardedSummary, outside.writing, outside.failure, meetingId]);
  const guardedExtraction = useMemo(() => ({ ...actionExtraction, extract: async () => askFirst(() => void actionExtraction.extract(aiPrivate ? { confirmPrivate: true } : undefined)) }), [actionExtraction, askFirst, aiPrivate]);
  const guardedBookmarks = useMemo(() => ({ ...bookmarkSuggestions, suggest: async () => askFirst(() => void bookmarkSuggestions.suggest(aiPrivate ? { confirmPrivate: true } : undefined)) }), [bookmarkSuggestions, askFirst, aiPrivate]);
  // "Ask this meeting" is for finished meetings (not the running one, not demo).
  const showAsk = !isDemoActive && !isActiveMeeting;
  const meetingChat = useMeetingChat(meetingId, {
    enabled: showAsk,
    trackSession: showAsk && isCliAgent(llmProvider),
  });
  // Asking about a meeting kept out of AI asks first; the backend answers only with the person's yes.
  const guardedChat = useMemo(
    () => ({
      ...meetingChat,
      ask: async (question: string, opts?: AskOptions) =>
        askFirst(() => void meetingChat.ask(question, aiPrivate ? { confirmPrivate: true } : undefined), undefined, opts?.onDeclined),
    }),
    [meetingChat, askFirst, aiPrivate],
  );
  const chatExchanges = useMemo(() => answeredExchanges(meetingChat.items), [meetingChat.items]);
  const otherAiBusy =
    summaryGeneration.isGenerating || actionExtraction.isExtracting || bookmarkSuggestions.isSuggesting;
  const aiBusy = otherAiBusy || meetingChat.isAsking;
  useEffect(() => {
    aiBusyRef.current = aiBusy;
  }, [aiBusy]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "f") {
        if (activeTab === "transcript") {
          e.preventDefault();
          searchInputRef.current?.focus();
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        if (activeTab === "summary") {
          e.preventDefault();
          if (!summaryGeneration.isGenerating && meeting && !meeting.summary) {
            guardedSummary.generate();
          }
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [activeTab, summaryGeneration, guardedSummary, meeting]);

  // Where this view's translation sends the text, or null when it stays on this PC (a private meeting asks first otherwise).
  const translateSend = useMemo(() => translationSend(translationProvider, llmProvider), [translationProvider, llmProvider]);

  // On-demand translate a single segment
  const translateSegmentNow = useCallback(async (segmentId: string, text: string) => {
    if (!meetingId || !currentTargetLang) return;
    setTranslatingSegments((prev) => new Set(prev).add(segmentId));
    try {
      await translateSegments([segmentId], [text], meetingId, currentTargetLang, undefined, aiPrivate && translateSend !== null);
    } catch (err) {
      console.error("[MeetingDetails] Translate segment failed:", err);
      setTranslatingSegments((prev) => {
        const next = new Set(prev);
        next.delete(segmentId);
        return next;
      });
    }
  }, [meetingId, currentTargetLang, aiPrivate, translateSend]);

  const handleTranslateSegment = useCallback(async (segmentId: string, text: string) => {
    askFirst(() => void translateSegmentNow(segmentId, text), translateSend);
  }, [askFirst, translateSegmentNow, translateSend]);

  // Retranslate a single mismatched segment
  const handleRetranslateSegment = useCallback(async (segmentId: string, text: string) => {
    await handleTranslateSegment(segmentId, text);
  }, [handleTranslateSegment]);

  // Retranslate all mismatched segments
  const retranslateAllNow = useCallback(async () => {
    if (!meeting || !currentTargetLang) return;
    const mismatched = meeting.transcript
      .filter((s) => s.id && translations.has(s.id) && translations.get(s.id)!.target_lang !== currentTargetLang)
      .map((s) => ({ id: s.id!, text: s.text }));
    if (mismatched.length === 0) return;
    setRetranslating(true);
    for (const seg of mismatched) {
      setTranslatingSegments((prev) => new Set(prev).add(seg.id));
    }
    try {
      await translateSegments(
        mismatched.map((s) => s.id),
        mismatched.map((s) => s.text),
        meeting.id,
        currentTargetLang,
        undefined,
        aiPrivate && translateSend !== null,
      );
    } catch (err) {
      console.error("[MeetingDetails] Retranslate all failed:", err);
    } finally {
      setRetranslating(false);
    }
  }, [meeting, translations, currentTargetLang, aiPrivate, translateSend]);

  const handleRetranslateAll = useCallback(async () => {
    askFirst(() => void retranslateAllNow(), translateSend);
  }, [askFirst, retranslateAllNow, translateSend]);

  // Translation toolbar stats — use merged segments to match what the user sees
  const mergedSegments = useMemo(
    () => meeting ? mergeConsecutiveSegments(meeting.transcript) : [],
    [meeting?.transcript]
  );
  const totalSegments = mergedSegments.length;
  const translatedCount = mergedSegments.filter((s) => s.id && translations.has(s.id)).length;
  const mismatchedCount = mergedSegments.filter(
    (s) => s.id && translations.has(s.id) && translations.get(s.id)!.target_lang !== currentTargetLang
  ).length;
  const showToolbar = showPostMeetingTranslation && (translations.size > 0 || autoTranslateEnabled);

  // Export
  const handleExport = useCallback(async () => {
    if (!meeting) return;
    await exportMeetingAsMarkdown(meeting);
  }, [meeting]);

  const handleTitleChanged = useCallback((title: string) => {
    setMeeting((prev) => (prev ? { ...prev, title } : prev));
  }, []);

  // The AI names the meeting while it is open here (never over a title the user typed).
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    onMeetingTitleChanged((e) => {
      if (e.meeting_id === meetingId) handleTitleChanged(e.title);
    })
      .then((fn) => { if (cancelled) fn(); else unlisten = fn; })
      .catch(() => {});
    return () => { cancelled = true; unlisten?.(); };
  }, [meetingId, handleTitleChanged]);

  // Speaker memory named or suggested a person, or the after-meeting voice pass moved lines to another
  // person (or a rename elsewhere): the open meeting's speakers and the speaker of each line follow, so the
  // Speakers and Transcript tabs show the new names, colors and lines. Only the speakers are taken: the
  // text, the user's own edits, the open rows and the scroll position stay as they are.
  useEffect(() => {
    if (isDemoActive) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    onMeetingSpeakersUpdated((e) => {
      if (e.meeting_id && e.meeting_id !== meetingId) return;
      getMeeting(meetingId)
        .then((fresh) =>
          setMeeting((prev) =>
            prev && prev.id === fresh.id
              ? { ...prev, speakers: fresh.speakers, transcript: mergeLineSpeakers(prev.transcript, fresh.transcript) }
              : prev,
          ),
        )
        .catch(() => {});
    })
      .then((fn) => { if (cancelled) fn(); else unlisten = fn; })
      .catch(() => {});
    return () => { cancelled = true; unlisten?.(); };
  }, [meetingId, isDemoActive]);

  // A summary written by itself after the meeting, or a clean-up that removed its recording or
  // transcript (or the meeting): the open view follows instead of showing the old state.
  useMeetingExternalUpdates(meetingId, {
    onSummary: (summary) => {
      if (isDemoActive) return;
      setMeeting((prev) => (prev ? { ...prev, summary } : prev));
    },
    onChanged: () => {
      if (isDemoActive) return;
      getMeeting(meetingId).then(setMeeting).catch(() => { /* keeps what it shows */ });
      getRecordingInfo(meetingId).then((info) => setRecordingInfo(info ?? null)).catch(() => setRecordingInfo(null));
    },
    onGone: () => {
      if (isDemoActive) return;
      showToast(i18n.t("meeting:container.removedByCleanup"), "info");
      onBack();
    },
  });

  const handleBookmarksChanged = useCallback((bookmarks: MeetingBookmark[]) => {
    setMeeting((prev) => (prev ? { ...prev, bookmarks } : prev));
  }, []);

  // Name a remote speaker (`them:S1`): every line with that tag follows, and
  // the name is saved with the meeting (also used for its AI context).
  const handleRenameSpeaker = useCallback((speakerKey: string, name: string) => {
    setMeeting((prev) => (prev ? { ...prev, speakers: withSpeakerName(prev.speakers, speakerKey, name) } : prev));
    if (isDemoActive) return;
    // The same questions as in the Speakers tab ("Remember Jill's voice?"), asked as a toast here.
    renameFromTranscript(meetingId, speakerKey, name, () => setActiveTab("speakers")).catch((err) => {
      console.error("[MeetingDetails] Failed to save the speaker name:", err);
      showToast(i18n.t("meeting:container.speakerSaveFailed"), "error");
    });
  }, [meetingId, isDemoActive]);

  // A name saved from the Speakers tab: the open meeting follows, so the Transcript tab labels change too.
  const handleSpeakerRenamed = useCallback((speakerKey: string, name: string) => {
    setMeeting((prev) => (prev ? { ...prev, speakers: withSpeakerName(prev.speakers, speakerKey, name) } : prev));
  }, []);

  const handleScrollHandled = useCallback(() => setScrollToSegmentIndex(null), []);

  // Opened from a citation or a memory source: the Transcript tab, at that moment (also when this meeting is already open).
  const moment = useMeetingStore((s) => s.selectedMeetingMoment);
  const handledMoment = useRef<number | null>(null);
  useEffect(() => {
    if (!moment || !meeting || meeting.id !== meetingId || handledMoment.current === moment.nonce) return;
    handledMoment.current = moment.nonce;
    setActiveTab("transcript");
    const at = rawIndexAtMs(meeting.transcript, new Date(meeting.start_time).getTime(), moment.ms);
    if (at !== null) setScrollToSegmentIndex(at);
  }, [moment, meeting, meetingId]);

  const handleToggleTranslationVisibility = useCallback(() => setTranslationsVisible((v) => !v), []);

  if (loading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
        <p className="text-xs text-muted-foreground">{t("container.loading")}</p>
      </div>
    );
  }

  if (error || !meeting) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <p className="text-xs text-red-400">{error || t("container.notFound")}</p>
        <button onClick={onBack} className="text-xs text-primary hover:underline cursor-pointer">{t("container.goBack")}</button>
      </div>
    );
  }

  return (
    // The mark lets the text selection toolbar know a selection comes from a meeting kept out of AI.
    <div className="flex h-full flex-col" data-ai-private={aiPrivate ? "true" : undefined}>
      <MeetingHeader
        meeting={meeting}
        stats={stats}
        onBack={onBack}
        onTitleChanged={handleTitleChanged}
        ai={{
          onGenerateSummary: () => {
            setActiveTab("summary");
            if (!summaryGeneration.isGenerating) {
              guardedSummary.generate();
            }
          },
          onExtractActions: () => {
            setActiveTab("actions");
            if (!actionExtraction.isExtracting) {
              guardedExtraction.extract();
            }
          },
          onSuggestBookmarks: () => {
            setActiveTab("bookmarks");
            if (!bookmarkSuggestions.isSuggesting) {
              void guardedBookmarks.suggest();
            }
          },
          onRecognizePeople: isDemoActive ? undefined : recognizePeopleIn,
          isSummaryGenerating: summaryGeneration.isGenerating,
          isActionsExtracting: actionExtraction.isExtracting,
          isBookmarksSuggesting: bookmarkSuggestions.isSuggesting,
        }}
      />

      <MeetingTabBar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        meeting={meeting}
        showAsk={showAsk}
        aiLogCount={meeting.ai_interactions.length + chatExchanges.length}
      />

      <RetentionNote meeting={meeting} />

      {canEditTranscript && meeting.summary && editing.status?.summary_stale && (
        <StaleSummaryBanner
          busy={summaryGeneration.isGenerating}
          onRegenerate={() => {
            setActiveTab("summary");
            if (!summaryGeneration.isGenerating) guardedSummary.generate();
          }}
        />
      )}

      <div className={`flex-1 min-h-0 ${activeTab === "transcript" || activeTab === "ask" ? "overflow-hidden flex flex-col" : "overflow-y-auto"}`} role="tabpanel">
        {/* Transcript stays mounted (hidden) so switching back is instant */}
        <div className={activeTab === "transcript" ? "flex flex-1 min-h-0 flex-col" : "hidden"}>
          <TranscriptEditBar editing={editing} versions={versions} onOpenVersions={() => setVersionsOpen(true)} />
          <TranscriptView
            segments={meeting.transcript}
            mergedSegments={mergedSegments}
            isVisible={activeTab === "transcript"}
            search={search}
            meetingStartTime={new Date(meeting.start_time).getTime()}
            recordingOffsetMs={recordingInfo?.offset_ms ?? 0}
            speakers={meeting.speakers}
            searchInputRef={searchInputRef}
            bookmarks={meeting.bookmarks}
            meetingId={meeting.id}
            onBookmarksChanged={handleBookmarksChanged}
            onRenameSpeaker={handleRenameSpeaker}
            initialScrollToIndex={scrollToSegmentIndex}
            onScrollHandled={handleScrollHandled}
            translations={translations}
            translatingSegments={translatingSegments}
            translationDisplayMode={displayMode}
            currentTargetLang={currentTargetLang}
            showTranslations={translationsVisible}
            onTranslateSegment={handleTranslateSegment}
            onRetranslateSegment={handleRetranslateSegment}
            showToolbar={showToolbar}
            translatedCount={translatedCount}
            totalSegments={totalSegments}
            mismatchedCount={mismatchedCount}
            onDisplayModeChange={setDisplayMode}
            onRetranslateAll={handleRetranslateAll}
            onToggleTranslationVisibility={handleToggleTranslationVisibility}
            retranslating={retranslating}
            editing={editing.rowEditing}
          />
        </div>
        {activeTab === "summary" && (
          <>
            <SummaryView meeting={meeting} generation={summaryView} onExport={handleExport} />
          </>
        )}
        {activeTab === "notes" && (
          <NotesTab
            meetingId={meeting.id}
            title={meeting.title}
            aiPrivate={aiPrivate}
            askFirst={askFirst}
            onJump={(ms) => {
              const seg = segmentAt(meeting.transcript, ms, new Date(meeting.start_time).getTime());
              const idx = seg ? meeting.transcript.indexOf(seg) : -1;
              setScrollToSegmentIndex(idx >= 0 ? idx : null);
              setActiveTab("transcript");
            }}
          />
        )}
        {activeTab === "ask" && showAsk && (
          <AskMeetingTab
            chat={guardedChat}
            meetingId={meetingId}
            otherTaskRunning={otherAiBusy}
            unavailableReason={meeting.transcript.length === 0 && !meeting.summary ? t("container.noTranscriptToAsk") : null}
          />
        )}
        {activeTab === "ai" && (
          <AIInteractionLog
            interactions={meeting.ai_interactions}
            chat={chatExchanges}
            expandedId={expandedInteraction}
            onToggle={(id) => setExpandedInteraction(expandedInteraction === id ? null : id)}
          />
        )}
        {activeTab === "speakers" && (
          <SpeakersTab
            key={speakersRev}
            meeting={meeting}
            persist={!isDemoActive}
            onSpeakerRenamed={handleSpeakerRenamed}
            onSegmentClick={(idx) => {
              setScrollToSegmentIndex(idx);
              setActiveTab("transcript");
            }}
          />
        )}
        {activeTab === "actions" && (
          <ActionItemsTab
            meeting={meeting}
            extraction={guardedExtraction}
            onItemsUpdated={(items) =>
              setMeeting((prev) => (prev ? { ...prev, action_items: items } : prev))
            }
          />
        )}
        {activeTab === "bookmarks" && (
          <BookmarksTab
            meeting={meeting}
            onBookmarkUpdated={(bookmarks) =>
              setMeeting((prev) => (prev ? { ...prev, bookmarks } : prev))
            }
            onNavigateToBookmark={(bookmark) => {
              // Find the segment index matching this bookmark
              const idx = meeting.transcript.findIndex(
                (s) => (bookmark.segment_id && s.id === bookmark.segment_id)
                  || s.timestamp_ms === bookmark.timestamp_ms
              );
              setScrollToSegmentIndex(idx >= 0 ? idx : null);
              setActiveTab("transcript");
            }}
            suggestions={guardedBookmarks}
          />
        )}
      </div>

      <VersionsPanel
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        meetingId={meetingId}
        versions={versions}
        onVersions={setVersions}
        onSwitched={(v) => void handleSwitched(v)}
        onCompare={(left, right) => setCompare({ left, right })}
        info={retranscribeInfo}
        onTranscribeAgain={() => setRetranscribeOpen(true)}
      />
      <CompareVersions
        open={compare !== null}
        onClose={() => setCompare(null)}
        meetingId={meetingId}
        meetingStartMs={new Date(meeting.start_time).getTime()}
        versions={versions}
        leftId={compare?.left ?? null}
        rightId={compare?.right ?? null}
      />
      <RetranscribeDialog
        open={retranscribeOpen}
        onClose={() => setRetranscribeOpen(false)}
        meetingId={meetingId}
        info={retranscribeInfo}
        onStarted={refreshVersions}
        aiPrivate={aiPrivate}
      />
      <ConfirmDialog
        open={offerSummary !== null && !!meeting.summary}
        title={t("container.regenerate.title")}
        body={offerSummary ? t("container.regenerate.body", { label: offerSummary.label }) : undefined}
        confirmLabel={t("container.regenerate.confirm")}
        cancelLabel={t("container.regenerate.cancel")}
        onConfirm={() => {
          setOfferSummary(null);
          setActiveTab("summary");
          if (!summaryGeneration.isGenerating) guardedSummary.generate();
        }}
        onCancel={() => setOfferSummary(null)}
      />
      <ConfirmDialog
        open={askPrivate !== null}
        title={askPrivate ? t(`container.privateAsk.${askPrivate.send.kind}.title`) : ""}
        body={askPrivate ? t(`container.privateAsk.${askPrivate.send.kind}.body`, { service: askPrivate.send.service }) : undefined}
        confirmLabel={askPrivate ? t(`container.privateAsk.${askPrivate.send.kind}.confirm`) : ""}
        cancelLabel={t("container.privateAsk.cancel")}
        onConfirm={() => {
          const run = askPrivate?.run;
          setAskPrivate(null);
          run?.();
        }}
        onCancel={() => {
          askPrivate?.declined?.();
          setAskPrivate(null);
        }}
      />
      <ConfirmDialog
        open={exportAsk !== null}
        title={t("container.privateAsk.export.title")}
        body={exportAsk ? t("container.privateAsk.export.body", { service: exportAsk.folder }) : undefined}
        confirmLabel={t("container.privateAsk.export.confirm")}
        cancelLabel={t("container.privateAsk.cancel")}
        onConfirm={() => answerExport(true)}
        onCancel={() => answerExport(false)}
      />

      {/* "Recognize people" ended: who spoke in this meeting, for the person to check and save */}
      {reviewOpen && !isDemoActive && <RecognizeReviewDialog meetingId={meetingId} />}

      {/* Audio Player — sticky bottom bar */}
      {recordingProcessing && <AudioPlayerSkeleton />}
      {recordingInfo && !recordingProcessing && (
        <AudioPlayer
          meetingId={meeting.id}
          meetingStartMs={new Date(meeting.start_time).getTime()}
          recordingPath={recordingInfo.path}
          recordingSize={recordingInfo.size_bytes}
          recordingOffsetMs={recordingInfo.offset_ms}
          durationMs={recordingInfo.duration_ms}
          waveformData={recordingInfo.waveform_data ?? null}
          layout={recordingInfo.layout}
          bookmarks={meeting.bookmarks}
          topicSections={meeting.topic_sections}
        />
      )}
    </div>
  );
}
