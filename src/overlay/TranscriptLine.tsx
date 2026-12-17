// Sub-PRD 4 / Task 13: Individual transcript line component
// Displays timestamp, speaker label, and text for a single transcript segment.
// Speaker color is dynamic via speakerStore; confidence underline when enabled.
// SP2 Task 7: Hover bookmark icon, right-click context menu, bookmarked line indicator.

import { Tooltip } from "../ui/Tooltip";
import { TruncatedText } from "../ui/TruncatedText";
import { useT } from "../i18n";
import { ActionTip } from "./ActionTip";
import { readableOn, readingTextColor, useIsLight } from "../lib/themeText";
import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { Bookmark as BookmarkIcon, Check, UserCheck, X } from "lucide-react";
import { LineSpeakerPopover } from "./LineSpeakerPopover";
import { lineKindOf } from "../lib/lineSpeaker";
import type { TranscriptSegment } from "../lib/types";
import { bubbleIds, type PickKind } from "../lib/transcriptSelection";
import { useMeetingStore } from "../stores/meetingStore";
import { useSpeakerStore } from "../stores/speakerStore";
import { useConfigStore } from "../stores/configStore";
import { useBookmarkStore } from "../stores/bookmarkStore";
import { useTranslationStore } from "../stores/translationStore";
import { TranscriptContextMenu } from "./TranscriptContextMenu";
import { showBookmarkToast } from "./BookmarkToast";
import { remoteKeyOf, remoteSpeakerColor, defaultRemoteSpeakerName } from "../lib/speakerLabels";
import { speakerDisplayName } from "../lib/displayNames";
import { meetingBase, relMs } from "../lib/time";

// Module-level singleton: ensures only one hover tooltip is visible at a time.
// When a new line is hovered, it dismisses the previous tooltip first.
let dismissActiveTooltip: (() => void) | null = null;

interface TranscriptLineProps {
  segment: TranscriptSegment;
  /** Optional search query to highlight matches */
  searchQuery?: string;
  /** Present on a line you can pick (a final one): its select circle and the gestures. */
  selection?: LineSelection;
}

export interface LineSelection {
  selected: boolean;
  /** Something is picked: every select circle shows, so more lines can be added. */
  active: boolean;
  /** The select circle, Ctrl/Cmd-click or Shift-click. */
  onPick: (kind: PickKind) => void;
  /** Double-click: ask about this line alone. */
  onQuickAsk: () => void;
}

/** What a click on these controls is for, not for picking the line. */
const OWN_CONTROLS = "button, input, a, [contenteditable], [data-no-transcript-select]";

function pickKind(e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): PickKind {
  if (!e.shiftKey) return "toggle";
  return e.ctrlKey || e.metaKey ? "add-range" : "range";
}

/**
 * Renders a single transcript segment with:
 * - Formatted timestamp (MM:SS)
 * - Speaker label with dynamic color from speakerStore
 * - Text content (italic/lighter for interim, normal for final)
 * - Confidence underline when confidenceHighlightEnabled and below threshold
 * - Hover state showing full timestamp with milliseconds
 */
export function TranscriptLine({ segment, searchQuery, selection }: TranscriptLineProps) {
  const t = useT("overlay");
  const ids = bubbleIds(segment);
  const [isHovered, setIsHovered] = useState(false);
  // "Who said this line?": opened from the speaker label or the right-click menu.
  const [speakerOpen, setSpeakerOpen] = useState(false);
  const labelRef = useRef<HTMLElement | null>(null);
  const meetingStartTime = useMeetingStore((s) => s.meetingStartTime);
  const confidenceThreshold = useConfigStore((s) => s.confidenceThreshold);
  const confidenceHighlightEnabled = useConfigStore((s) => s.confidenceHighlightEnabled);
  const transcriptFontSize = useConfigStore((s) => s.transcriptFontSize ?? 13);
  const translationFontSize = useConfigStore((s) => s.translationFontSize ?? 12);
  const transcriptTextColor = useConfigStore((s) => s.transcriptTextColor ?? "#e4e4e7");
  const translationTextColor = useConfigStore((s) => s.translationTextColor ?? "#fbbf24");

  // Translation store subscriptions
  const translations = useTranslationStore((s) => s.translations);
  const translating = useTranslationStore((s) => s.translating);
  const displayMode = useTranslationStore((s) => s.displayMode);

  // SP2 Task 7: Bookmark state + context menu position
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const bookmark = useBookmarkStore((s) => s.getBookmarkForSegment(segment.id));
  const isBookmarked = !!bookmark;
  const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark);

  // Translation for this segment
  const translation = translations.get(segment.id);
  const isTranslating = translating.has(segment.id);

  // Resolve speaker ID — prefer explicit speaker_id, fall back to speaker field
  const baseSpeakerId = segment.speaker_id ?? (segment.speaker === "User" ? "you" : "them");
  const isPending = baseSpeakerId === "__pending";
  // A tagged line from the other side of an online call shows its person
  // ("Speaker 2", or the name given), not the shared "Them".
  const remoteKey = remoteKeyOf({ ...segment, speaker_id: baseSpeakerId });
  const speakerId = remoteKey ?? baseSpeakerId;

  // Reactive: select the actual speaker object — triggers re-render on rename/merge
  const speaker = useSpeakerStore((s) => isPending ? undefined : s.speakers[speakerId]);
  const renameSpeaker = useSpeakerStore((s) => s.renameSpeaker);
  const confirmSuggestion = useSpeakerStore((s) => s.confirmSuggestion);
  const rejectSuggestion = useSpeakerStore((s) => s.rejectSuggestion);
  const ensureRemoteSpeaker = useSpeakerStore((s) => s.ensureRemoteSpeaker);
  const isLight = useIsLight();

  // Speaker memory: a speaker it matched shows the person's name (marked as a match), a fair match shows "John?".
  const suggestion = isPending ? undefined : speaker?.live_suggestion;
  const matched = isPending ? undefined : speaker?.live_match;
  const suggestionName = suggestion ? (suggestion.is_self ? t("audio:party.you") : suggestion.name) : "";
  const speakerLabel = isPending
    ? "..."
    : suggestion
      ? t("liveNames.maybe", { name: suggestionName })
      : speakerDisplayName(
          speaker?.display_name ?? (remoteKey && segment.speaker_tag ? defaultRemoteSpeakerName(segment.speaker_tag) : speakerId),
          t,
          speakerId,
          matched?.is_self,
        );
  const speakerHex = isPending
    ? "#6b7280"
    : suggestion
      ? suggestion.color
      : (speaker?.color ?? (remoteKey && segment.speaker_tag ? remoteSpeakerColor(segment.speaker_tag) : "#6b7280"));

  // The two default speaker colours have theme-aware text tokens, so the
  // transparency backing accounts for them; custom colours are adjusted instead.
  const tagColor = speakerHex.toLowerCase() === "#22c55e" ? "hsl(var(--success-text))"
    : speakerHex.toLowerCase() === "#f97316" ? "hsl(var(--speaker-interviewer-text))"
    : readableOn(speakerHex, isLight ? "light" : "dark");

  // Elapsed time since the meeting start; the segment stamp is epoch or already relative, depending on the provider.
  const elapsedMs = relMs(segment.timestamp_ms, meetingBase(meetingStartTime, [segment.timestamp_ms]));

  const totalSeconds = Math.floor(elapsedMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const millis = elapsedMs % 1000;

  const shortTimestamp = hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
  const fullTimestamp = `${shortTimestamp}.${String(millis).padStart(3, "0")}`;
  const bookmarkTime = `${hours > 0 ? `${hours}:` : ""}${minutes}:${String(seconds).padStart(2, "0")}`;

  // Renaming a person (every line of theirs): not for pending or fixed speakers (you, them, room).
  const canRename = !isPending && speakerId !== "you" && speakerId !== "them" && speakerId !== "room";
  // Giving just this line to another person: the other people of the call, tagged or not.
  const canChangeSpeaker = lineKindOf({ speaker: segment.speaker, speaker_id: baseSpeakerId }) !== null;
  // The box starts with the name, not with the question mark of "John?".
  const currentName = suggestion ? speakerDisplayName(speaker?.display_name ?? speakerId, t, speakerId) : speakerLabel;

  const renameEverywhere = (name: string) => {
    const trimmed = name.trim();
    if (trimmed && trimmed !== currentName) {
      if (remoteKey && segment.speaker_tag) ensureRemoteSpeaker(segment.speaker_tag);
      renameSpeaker(speakerId, trimmed);
    }
  };

  const closeSpeaker = () => {
    setSpeakerOpen(false);
    labelRef.current?.focus();
  };

  // SP2 Task 7: Bookmark handlers
  const handleToggleBookmark = () => {
    const result = toggleBookmark(segment.id, segment.timestamp_ms);
    if (result) {
      showBookmarkToast(result.id, elapsedMs);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(segment.text);
  };

  const handleAddNote = () => {
    let bm = bookmark;
    if (!bm) {
      bm = useBookmarkStore.getState().addBookmark(segment.timestamp_ms, undefined, segment.id);
    }
    showBookmarkToast(bm.id, elapsedMs);
  };

  // Confidence underline: low confidence text gets a dotted underline + reduced opacity
  const isLowConfidence =
    segment.is_final &&
    confidenceHighlightEnabled &&
    segment.confidence > 0 &&
    segment.confidence < confidenceThreshold;

  // Words still being recognized at the end of a final line (interim),
  // shown dimmed after its final text.
  const pendingTail =
    segment.pending_text && segment.pending_text.startsWith(segment.text)
      ? segment.pending_text.slice(segment.text.length)
      : null;

  // Highlight search matches in text
  const renderText = () => {
    const text = segment.text;

    if (!searchQuery || searchQuery.trim().length === 0) {
      return <span>{text}</span>;
    }

    const query = searchQuery.trim().toLowerCase();
    const lowerText = text.toLowerCase();
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let matchIndex = lowerText.indexOf(query, lastIndex);

    while (matchIndex !== -1) {
      // Text before match
      if (matchIndex > lastIndex) {
        parts.push(
          <span key={`t-${lastIndex}`}>{text.slice(lastIndex, matchIndex)}</span>
        );
      }
      // Highlighted match
      parts.push(
        <span
          key={`m-${matchIndex}`}
          className="rounded-sm bg-highlight/30 px-0.5 text-highlight"
        >
          {text.slice(matchIndex, matchIndex + query.length)}
        </span>
      );
      lastIndex = matchIndex + query.length;
      matchIndex = lowerText.indexOf(query, lastIndex);
    }

    // Remaining text after last match
    if (lastIndex < text.length) {
      parts.push(<span key={`t-${lastIndex}`}>{text.slice(lastIndex)}</span>);
    }

    return <>{parts}</>;
  };

  // Hover translation tooltip state
  const [showTranslationTooltip, setShowTranslationTooltip] = useState(false);
  const hasHoverTranslation = displayMode === "hover" && !!translation;
  const lineRef = useRef<HTMLDivElement>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  // Dismiss this tooltip (used by module-level singleton + scroll handler)
  const dismissTooltip = () => {
    setShowTranslationTooltip(false);
    setIsHovered(false);
    if (dismissActiveTooltip === dismissTooltip) dismissActiveTooltip = null;
  };

  // Sync tooltip visibility when displayMode changes while already hovering
  useEffect(() => {
    if (isHovered && hasHoverTranslation) {
      setShowTranslationTooltip(true);
      dismissActiveTooltip = dismissTooltip;
    } else if (!hasHoverTranslation) {
      setShowTranslationTooltip(false);
    }
  }, [isHovered, hasHoverTranslation]);

  // Dismiss tooltip when scroll container scrolls (auto-scroll moves line from under cursor)
  useEffect(() => {
    if (!showTranslationTooltip || !lineRef.current) return;
    const scrollParent = lineRef.current.closest("[data-scroll-container]") as HTMLElement | null;
    if (!scrollParent) return;
    const handleScroll = () => dismissTooltip();
    scrollParent.addEventListener("scroll", handleScroll, { passive: true });
    return () => scrollParent.removeEventListener("scroll", handleScroll);
  }, [showTranslationTooltip]);

  return (
    <div
      ref={lineRef}
      data-segment-id={segment.id}
      data-segment-ids={selection ? ids.join(" ") : undefined}
      data-selected={selection ? selection.selected : undefined}
      // A plain click and a plain drag are left to the text (select, copy). Ctrl/Cmd or
      // Shift pick the line, so the browser must not also extend a text range.
      onMouseDown={selection ? (e) => {
        if (e.button !== 0 || !(e.shiftKey || e.ctrlKey || e.metaKey)) return;
        if ((e.target as Element).closest(OWN_CONTROLS)) return;
        e.preventDefault();
      } : undefined}
      onClick={selection ? (e) => {
        if (!(e.shiftKey || e.ctrlKey || e.metaKey)) return;
        if ((e.target as Element).closest(OWN_CONTROLS)) return;
        selection.onPick(pickKind(e));
      } : undefined}
      onDoubleClick={selection ? (e) => {
        if (e.shiftKey || e.ctrlKey || e.metaKey) return;
        if ((e.target as Element).closest(OWN_CONTROLS)) return;
        // The double-click's own word highlight is not wanted next to the answer.
        window.getSelection()?.removeAllRanges();
        selection.onQuickAsk();
      } : undefined}
      className={`group relative flex items-start gap-2.5 rounded-lg ${selection ? "pl-6" : "pl-2"} pr-2 py-[7px] transition-colors duration-100 border-l-[3px] transcript-line-enter ${selection?.selected ? "bg-primary/10 ring-1 ring-inset ring-primary/40" : "hover:bg-accent/25"}`}
      style={{ borderLeftColor: isBookmarked ? 'hsl(var(--primary))' : isPending ? "transparent" : `${speakerHex}66` }}
      onMouseEnter={(e) => {
        // Dismiss any other line's tooltip first (singleton)
        dismissActiveTooltip?.();
        setIsHovered(true);
        setMousePos({ x: e.clientX, y: e.clientY });
        if (hasHoverTranslation) {
          setShowTranslationTooltip(true);
          dismissActiveTooltip = dismissTooltip;
        }
      }}
      onMouseLeave={dismissTooltip}
      onContextMenu={handleContextMenu}
    >
      {selection && (
        // The select circle: shown on hover or focus, and on every line once something is picked.
        // A mouse press does not take focus, so the Assist key keeps working after a click.
        <button
          type="button"
          role="checkbox"
          aria-checked={selection.selected}
          aria-label={t("transcriptLine.selectLine", { speaker: speakerLabel, time: shortTimestamp })}
          data-no-transcript-select
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => selection.onPick(pickKind(e))}
          className="ui-focus ui-focus-sm absolute inset-y-0 left-0 z-[1] flex w-6 cursor-pointer items-start justify-center rounded-l-lg pt-[10px]"
        >
          <span
            aria-hidden="true"
            className={`flex h-3.5 w-3.5 items-center justify-center rounded-full ring-1 ring-inset transition-[opacity,background-color] duration-100 ${
              selection.selected
                ? "bg-primary text-primary-foreground ring-primary opacity-100"
                : `bg-background/60 ring-muted-foreground/60 group-hover:opacity-100 group-focus-within:opacity-100 ${selection.active ? "opacity-70" : "opacity-0"}`
            }`}
          >
            {selection.selected && <Check className="h-2.5 w-2.5" strokeWidth={3.5} />}
          </span>
        </button>
      )}

      {/* Timestamp */}
      <Tooltip content={fullTimestamp}>
        <span className="mt-[3px] shrink-0 text-[0.6875rem] tabular-nums text-muted-foreground/45 font-medium tracking-tight">
          {isHovered ? fullTimestamp : shortTimestamp}
        </span>
      </Tooltip>

      {/* Speaker label: click to change who said this line, or to rename the person */}
      {canChangeSpeaker ? (
        <TruncatedText
          as="button"
          type="button"
          innerRef={labelRef}
          text={speakerLabel}
          tip={<ActionTip name={t("transcriptLine.clickToRename")} help={t("transcriptLine.help.changeSpeaker")} />}
          className="ui-focus ui-focus-sm mt-[3px] max-w-[45%] shrink-0 cursor-pointer rounded-sm text-left text-[0.6875rem] font-semibold tracking-tight hover:underline"
          style={{ color: tagColor }}
          onClick={() => setSpeakerOpen((open) => !open)}
          aria-haspopup="dialog"
          aria-expanded={speakerOpen}
          data-no-transcript-select
        />
      ) : (
        <TruncatedText
          text={speakerLabel}
          className={`mt-[3px] max-w-[45%] shrink-0 text-[0.6875rem] font-semibold tracking-tight ${isPending ? "animate-pulse" : ""}`}
          style={{ color: tagColor }}
          data-no-transcript-select
        />
      )}
      {canChangeSpeaker && (
        <LineSpeakerPopover
          open={speakerOpen}
          onClose={closeSpeaker}
          anchorRef={labelRef}
          segment={{ ...segment, speaker_id: baseSpeakerId }}
          ids={ids}
          currentName={currentName}
          onRenameEverywhere={canRename ? renameEverywhere : undefined}
        />
      )}

      {/* A name that came from a voice NexQ remembers */}
      {matched && (
        <Tooltip content={t("liveNames.recognized")}>
          <span className="mt-[3px] shrink-0 text-muted-foreground/60" data-testid="live-recognized">
            <UserCheck className="h-3 w-3" aria-label={t("liveNames.recognized")} />
          </span>
        </Tooltip>
      )}

      {/* "John?": one click to say yes or no (shown on hover; the card at the bottom always offers it) */}
      {suggestion && (
        <span className="mt-[2px] inline-flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity" data-testid="live-suggestion" data-no-transcript-select>
          <Tooltip content={t("liveNames.yes", { name: suggestionName })}>
            <button
              type="button"
              onClick={() => confirmSuggestion(speakerId)}
              className="ui-focus rounded p-0.5 text-success hover:bg-success/10 cursor-pointer"
              aria-label={t("liveNames.yes", { name: suggestionName })}
            >
              <Check className="h-3 w-3" />
            </button>
          </Tooltip>
          <Tooltip content={t("liveNames.no", { name: suggestionName })}>
            <button
              type="button"
              onClick={() => rejectSuggestion(speakerId)}
              className="ui-focus rounded p-0.5 text-muted-foreground hover:bg-secondary cursor-pointer"
              aria-label={t("liveNames.no", { name: suggestionName })}
            >
              <X className="h-3 w-3" />
            </button>
          </Tooltip>
        </span>
      )}

      {/* Text content + translation + bookmark note */}
      <div className="flex-1 min-w-0 relative">
        <Tooltip content={t("transcriptLine.confidence", { percent: Math.round(segment.confidence * 100) })} disabled={!isLowConfidence}>
        <span
          className={`leading-[1.65] ${
            segment.is_final
              ? "text-foreground"
              : "text-foreground/45 italic"
          } ${
            isLowConfidence
              ? "border-b border-dotted border-white/30 opacity-70"
              : ""
          }`}
          style={{ fontSize: `${transcriptFontSize}px`, color: segment.is_final ? readingTextColor(transcriptTextColor) : undefined }}
        >
          {renderText()}
          {pendingTail && (
            <span className="italic" style={{ opacity: 0.45 }}>
              {pendingTail}
            </span>
          )}
        </span>
        </Tooltip>

        {/* Inline translation — visible below the original text */}
        {displayMode === "inline" && (
          <div className="mt-1 leading-[1.5]" style={{ fontSize: `${translationFontSize}px`, color: readableOn(translationTextColor, isLight ? "light" : "dark", 5.4) }}>
            {isTranslating ? (
              <span className="text-muted-foreground/40 animate-pulse">{t("transcriptLine.translating")}</span>
            ) : translation ? (
              translation.translated_text
            ) : null}
          </div>
        )}

        {/* Hover translation tooltip — rendered via portal to bypass transform containing block */}
        {showTranslationTooltip && hasHoverTranslation && createPortal(
          <div
            className="fixed z-[9999] max-w-[420px] rounded-lg border border-white/15 px-3.5 py-2.5 shadow-2xl pointer-events-none"
            style={{
              backgroundColor: '#1a1a2e',
              left: `${Math.min(mousePos.x + 16, window.innerWidth - 440)}px`,
              top: `${Math.max(8, mousePos.y - 90)}px`,
            }}
          >
            <p style={{ fontSize: `${translationFontSize + 1}px`, color: readableOn(translationTextColor, isLight ? "light" : "dark", 5.4) }} className="leading-[1.6]">
              {translation.translated_text}
            </p>
            <div className="mt-1.5 flex items-center gap-1.5 text-[0.6rem] text-muted-foreground/50">
              <span className="rounded bg-white/8 px-1.5 py-0.5 font-medium tracking-wider">
                {translation.source_lang.toUpperCase()} → {translation.target_lang.toUpperCase()}
              </span>
              <span>·</span>
              <span>{translation.provider}</span>
            </div>
          </div>,
          document.body
        )}

        {/* Bookmark note — quote-style, sized proportional to transcript text */}
        {isBookmarked && bookmark?.note && (
          <div
            className="mt-1.5 flex items-start gap-2 rounded-md border-l-2 border-primary/30 bg-primary/5 px-2.5 py-1.5"
          >
            <p
              className="leading-[1.5] text-primary/70 italic"
              style={{ fontSize: `${Math.max(11, transcriptFontSize - 2)}px` }}
            >
              {bookmark.note}
            </p>
          </div>
        )}
      </div>

      {/* Hover bookmark icon */}
      <div className="absolute right-1 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
        <Tooltip
          content={
            <ActionTip
              name={isBookmarked ? t("transcriptLine.removeBookmarkLine", { speaker: speakerLabel, time: bookmarkTime }) : t("transcriptLine.bookmarkLine", { speaker: speakerLabel, time: bookmarkTime })}
              help={isBookmarked ? t("transcriptLine.help.removeBookmark") : t("transcriptLine.help.bookmark")}
            />
          }
        >
          <button
            onClick={handleToggleBookmark}
            className="-m-1 rounded p-1.5 hover:bg-accent/50 transition-colors ui-focus"
            aria-label={isBookmarked ? t("transcriptLine.removeBookmarkLine", { speaker: speakerLabel, time: bookmarkTime }) : t("transcriptLine.bookmarkLine", { speaker: speakerLabel, time: bookmarkTime })}
          >
            <BookmarkIcon className={`h-3 w-3 ${isBookmarked ? "fill-primary text-primary" : "text-muted-foreground/40"}`} aria-hidden="true" />
          </button>
        </Tooltip>
      </div>

      {/* Right-click context menu — rendered via portal to bypass transform containing block */}
      {contextMenu && createPortal(
        <TranscriptContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          isBookmarked={isBookmarked}
          onBookmark={handleToggleBookmark}
          onAddNote={handleAddNote}
          onCopy={handleCopy}
          onChangeSpeaker={canChangeSpeaker ? () => setSpeakerOpen(true) : undefined}
          onClose={() => setContextMenu(null)}
        />,
        document.body
      )}
    </div>
  );
}
