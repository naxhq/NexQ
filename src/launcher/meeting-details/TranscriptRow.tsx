import { memo, useCallback, useEffect, useRef, useState } from "react";
import { readableOn, readingTextColor, useIsLight } from "../../lib/themeText";
import { createPortal } from "react-dom";
import { Bookmark as BookmarkIcon, EyeOff, Globe, Pencil, RefreshCw, Undo2 } from "lucide-react";
import { Tooltip } from "../../ui";
import { useT } from "../../i18n";
import { ActionTip } from "./ActionTip";
import type { TranslationResult, TranslationDisplayMode } from "../../lib/types";
import type { MergedSegment } from "../../lib/mergeSegments";
import { diffWords } from "../../lib/wordDiff";
import type { MovePerson } from "../../lib/pastLineSpeaker";
import { PastLineSpeakerPopover } from "./PastLineSpeakerPopover";

/** Giving the lines of a saved meeting to another person of that meeting (see `lib/pastLineSpeaker.ts`). */
export interface RowSpeakerTools {
  /** The people of the meeting lines can be given to. */
  people: () => MovePerson[];
  /** The row is a line of the other side (the user's own lines cannot be given away). */
  canGive: (row: MergedSegment) => boolean;
  /** The person the row is under now (null: no speaker of its own). */
  personOf: (row: MergedSegment) => string | null;
  /** How many lines a person has now (null: the lines without a speaker). */
  countOf: (key: string | null) => number;
  /** Gives the lines of this row to the person. */
  moveRow: (row: MergedSegment, target: string) => void;
  /** Gives all lines of a person (null: those without a speaker) to another. */
  moveAll: (from: string | null, target: string) => void;
}

/** What a row of a saved meeting can do to its transcript (the original is never lost). */
export interface RowEditing {
  /** Show the lines as they were said, edits aside. */
  showOriginal: boolean;
  /** The user saved new text for the row. */
  onSave: (row: MergedSegment, text: string) => void;
  /** Take the row out of the transcript (it stays, collapsed, and can be restored). */
  onHide: (row: MergedSegment) => void;
  /** Put the original back: the text and the speaker of the lines. */
  onRestore: (row: MergedSegment) => void;
  /** Bring a removed row back and nothing else: an edited text and a person it was given to stay. */
  onUnhide: (row: MergedSegment) => void;
  /** Who said the line: give it, or all lines of its speaker, to another person of the meeting. */
  speakers?: RowSpeakerTools;
}

export interface TranscriptRowProps {
  segment: MergedSegment;
  /** Merged-segment index; written to `data-index` for the virtualizer. */
  index: number;
  /** Virtualizer `measureElement` (stable callback ref). */
  measureRef?: (el: HTMLElement | null) => void;
  isActive: boolean;
  isSelected: boolean;
  isBookmarked: boolean;
  bookmarkNote?: string;
  /** Translation for this segment; undefined when none or translations are hidden. */
  translation?: TranslationResult;
  isTranslating?: boolean;
  translationDisplayMode?: TranslationDisplayMode;
  currentTargetLang?: string;
  /** Search highlight offsets for this row (undefined when the row has no matches). */
  matchOffsets?: number[];
  searchQuery: string;
  isSearchMatch: boolean;
  timestampLabel: string;
  speakerLabel: string;
  speakerColorClass: string;
  speakerColorHex?: string;
  /** Remote speaker key (`them:S1`) when the speaker label can be renamed. */
  renameKey?: string;
  onRenameSpeaker?: (speakerKey: string, name: string) => void;
  transcriptFontSize: number;
  transcriptTextColor: string;
  translationFontSize: number;
  translationTextColor: string;
  /** Show the hover bookmark button and enable the context menu. */
  canBookmark: boolean;
  /** Row clicked: toggles selection and seeks the audio when it is playing. */
  onSeek: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  onContextMenu?: (e: React.MouseEvent, index: number) => void;
  onTranslate?: (id: string, text: string) => void;
  onRetranslate?: (id: string, text: string) => void;
  /** Saved meetings only: edit, hide and restore lines. */
  editing?: RowEditing;
  /** The "who said this?" popover of this row is open (it can also be opened from the row's menu). */
  speakerPickerOpen?: boolean;
  /** For a row given to another person: the name it was saved under (shown when the mark is hovered). */
  savedSpeakerLabel?: string;
  /** Opens or closes the "who said this?" popover of a row. */
  onSpeakerPicker?: (id: string, open: boolean) => void;
}

function TranscriptRowImpl({
  segment,
  index,
  measureRef,
  isActive,
  isSelected,
  isBookmarked,
  bookmarkNote,
  translation,
  isTranslating = false,
  translationDisplayMode,
  currentTargetLang,
  matchOffsets,
  searchQuery,
  isSearchMatch,
  timestampLabel,
  speakerLabel,
  speakerColorClass,
  speakerColorHex,
  renameKey,
  onRenameSpeaker,
  transcriptFontSize,
  transcriptTextColor,
  translationFontSize,
  translationTextColor,
  canBookmark,
  onSeek,
  onToggleBookmark,
  onContextMenu,
  onTranslate,
  onRetranslate,
  editing,
  speakerPickerOpen = false,
  savedSpeakerLabel,
  onSpeakerPicker,
}: TranscriptRowProps) {
  const t = useT("meetingTranscript");
  const mode = useIsLight() ? "light" : "dark";
  const [editingText, setEditingText] = useState(false);
  // The speaker label's rename box, opened from the "who said this?" popover.
  const [renaming, setRenaming] = useState(false);
  const speakerBtnRef = useRef<HTMLButtonElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const setRef = useCallback(
    (el: HTMLDivElement | null) => {
      rowRef.current = el;
      measureRef?.(el);
    },
    [measureRef],
  );

  const isMismatched = !!(translation && currentTargetLang && translation.target_lang !== currentTargetLang);

  const showingOriginal = !!editing?.showOriginal;
  // Lines taken out of the transcript fold into one quiet line that brings them back.
  if (editing && segment.removed && !showingOriginal) {
    const n = segment.mergedCount;
    return (
      <div
        ref={setRef}
        data-index={index}
        data-testid="transcript-row-removed"
        data-segment-id={segment.id}
        className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-muted-foreground"
      >
        <EyeOff className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>{t("row.removedCount", { count: n })}</span>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => editing.onUnhide(segment)}
          className="ui-focus ui-r-md rounded-md px-1.5 py-0.5 font-medium text-foreground underline underline-offset-2 hover:bg-accent"
        >
          {t("row.restore")}
          <span className="sr-only"> {t("row.restoreTarget", { count: n })}</span>
        </button>
      </div>
    );
  }

  const shownText = showingOriginal ? segment.originalText : segment.text;
  // A line of the other side can be given to another person of the meeting (not while the original is shown).
  const tools = editing?.speakers;
  const canChangeSpeaker = !!tools && !showingOriginal && !segment.removed && tools.canGive(segment);
  const changed = segment.edited || segment.moved;
  const startEditing = editing && !segment.removed ? () => setEditingText(true) : undefined;

  return (
    <div
      ref={setRef}
      data-index={index}
      data-testid="transcript-row"
      data-segment-id={segment.id}
      tabIndex={-1}
      data-active={isActive || undefined}
      onClick={() => onSeek(segment.id)}
      onContextMenu={onContextMenu ? (e) => onContextMenu(e, index) : undefined}
      className={`group relative flex items-start gap-3 rounded-lg px-3 py-2 cursor-pointer transition-all duration-100 border-l-2 ${
        isActive
          ? "border-l-indigo-400 bg-indigo-500/[0.08]"
          : segment.speaker === "User" ? "border-l-speaker-user/20" : "border-l-speaker-interviewer/20"
      } ${
        isSelected
          ? "bg-primary/10 ring-1 ring-primary/20"
          : isSearchMatch
            ? "bg-highlight/10 ring-1 ring-highlight/20"
            : isActive
              ? ""
              : "hover:bg-secondary/20"
      }`}
    >
      {/* Timestamp */}
      <span className={`shrink-0 pt-0.5 text-xs tabular-nums font-medium ${
        isSelected ? "text-primary/70" : "text-muted-foreground/50"
      }`}>
        {timestampLabel}
      </span>

      {/* Bookmarked indicator — subtle filled icon near speaker label */}
      {isBookmarked && (
        <BookmarkIcon className="mt-1 h-2.5 w-2.5 shrink-0 fill-primary text-primary opacity-60" />
      )}

      {/* Speaker — a line of the other side opens "who said this?"; else a remote person's name can be set (click) */}
      {canChangeSpeaker && tools ? (
        <>
          {renaming && renameKey && onRenameSpeaker ? (
            <SpeakerNameEditor
              speakerKey={renameKey}
              label={speakerLabel}
              colorClass={speakerColorClass}
              colorHex={speakerColorHex}
              onRename={onRenameSpeaker}
              startOpen
              onDone={() => setRenaming(false)}
            />
          ) : (
            <ActionTip name={t("pastSpeaker.changeSpeaker")} effect={t("pastSpeaker.labelHelp")}>
              <button
                ref={speakerBtnRef}
                type="button"
                data-testid="change-speaker"
                aria-haspopup="dialog"
                aria-expanded={speakerPickerOpen}
                aria-label={t("pastSpeaker.labelAria", { name: speakerLabel })}
                onClick={(e) => {
                  e.stopPropagation();
                  onSpeakerPicker?.(segment.id, !speakerPickerOpen);
                }}
                className={`ui-focus ui-r-md shrink-0 cursor-pointer rounded pt-0.5 text-xs font-bold decoration-dotted underline-offset-2 hover:underline ${speakerColorClass}`}
                style={speakerColorHex ? { color: readableOn(speakerColorHex, mode) } : undefined}
              >
                {speakerLabel}
              </button>
            </ActionTip>
          )}
          {speakerPickerOpen && (
            <SpeakerPicker
              tools={tools}
              row={segment}
              anchorRef={speakerBtnRef}
              speakerLabel={speakerLabel}
              onClose={() => onSpeakerPicker?.(segment.id, false)}
              onRename={renameKey && onRenameSpeaker ? () => setRenaming(true) : undefined}
            />
          )}
        </>
      ) : renameKey && onRenameSpeaker ? (
        <SpeakerNameEditor
          speakerKey={renameKey}
          label={speakerLabel}
          colorClass={speakerColorClass}
          colorHex={speakerColorHex}
          onRename={onRenameSpeaker}
        />
      ) : (
        <span
          className={`shrink-0 pt-0.5 text-xs font-bold ${speakerColorClass}`}
          style={speakerColorHex ? { color: readableOn(speakerColorHex, mode) } : undefined}
        >
          {speakerLabel}
        </span>
      )}

      {/* Text content + bookmark note */}
      <div className="flex-1 min-w-0">
        {editingText && editing ? (
          <LineEditor
            initial={segment.text}
            fontSize={transcriptFontSize}
            lines={segment.mergedCount}
            onSave={(text) => {
              setEditingText(false);
              editing.onSave(segment, text);
            }}
            onCancel={() => setEditingText(false)}
          />
        ) : (
          <>
            <span
              className="leading-relaxed"
              style={{
                fontSize: `${transcriptFontSize}px`,
                color: isSelected ? undefined : readingTextColor(transcriptTextColor),
              }}
            >
              {matchOffsets ? (
                highlightText(shownText, searchQuery, matchOffsets, isSearchMatch)
              ) : segment.edited && !showingOriginal ? (
                <EditedWords original={segment.originalText} text={segment.text} />
              ) : (
                shownText
              )}
            </span>
            {editing && segment.removed && showingOriginal && <RowChip>{t("row.removedChip")}</RowChip>}
            {editing && segment.edited && !segment.removed && (
              <EditedMarker
                tip={showingOriginal ? t("row.tipEditedTo", { text: segment.text }) : t("row.tipOriginal", { text: segment.originalText })}
                label={showingOriginal ? t("row.editedHoverEdited") : t("row.editedHoverOriginal")}
              />
            )}
            {editing && segment.moved && !segment.removed && !showingOriginal && savedSpeakerLabel && (
              <EditedMarker
                tip={t("row.tipMovedFrom", { name: savedSpeakerLabel })}
                label={t("row.movedHover")}
                mark={t("row.movedMark")}
              />
            )}
          </>
        )}

        {/* Translation — inline, translating, or translate-on-demand button */}
        {isTranslating ? (
          <div className="mt-1 leading-[1.5]" style={{ fontSize: `${translationFontSize}px` }}>
            <span className="text-muted-foreground/40 animate-pulse">{t("row.translating")}</span>
          </div>
        ) : translation && translationDisplayMode === "inline" ? (
          <div className="mt-1 flex items-baseline gap-1.5 leading-[1.5]">
            <span style={{ fontSize: `${translationFontSize}px`, color: readableOn(translationTextColor, mode) }}>
              {translation.translated_text}
            </span>
            <span className={`shrink-0 rounded px-1 py-px text-[9px] font-bold tracking-wide ${
              isMismatched
                ? "text-orange-400 bg-orange-500/[0.08] border border-orange-500/15"
                : "text-muted-foreground/50 bg-foreground/[0.04]"
            }`}>
              {translation.source_lang.toUpperCase()} → {translation.target_lang.toUpperCase()}
            </span>
            {isMismatched && onRetranslate && segment.id && (
              <ActionTip name={t("row.retranslateTo", { lang: currentTargetLang?.toUpperCase() })} effect={t("help.retranslate")}>
                <button
                  onClick={(e) => { e.stopPropagation(); onRetranslate(segment.id, segment.text); }}
                  aria-label={t("row.retranslateTo", { lang: currentTargetLang?.toUpperCase() })}
                  className="shrink-0 flex items-center gap-0.5 rounded px-1 py-px text-[9px] font-semibold text-orange-400 hover:bg-orange-500/[0.08] transition-colors cursor-pointer"
                >
                  <RefreshCw className="h-2.5 w-2.5" />
                  {currentTargetLang?.toUpperCase()}
                </button>
              </ActionTip>
            )}
          </div>
        ) : !translation && onTranslate && segment.id && currentTargetLang ? (
          <button
            onClick={(e) => { e.stopPropagation(); onTranslate(segment.id, segment.text); }}
            className="mt-1 flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold text-muted-foreground/50 border border-dashed border-border/20 hover:text-primary/70 hover:border-primary/20 hover:bg-primary/[0.03] opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
          >
            <Globe className="h-2.5 w-2.5" />
            {t("row.translateTo", { lang: currentTargetLang.toUpperCase() })}
          </button>
        ) : null}

        {/* Bookmark note — quote-style, proportional to transcript text */}
        {isBookmarked && bookmarkNote && (
          <div className="mt-1.5 flex items-start gap-2 rounded-md border-l-2 border-primary/30 bg-primary/5 px-2.5 py-1.5">
            <p
              className="leading-[1.5] text-primary/70 italic"
              style={{ fontSize: `${Math.max(11, transcriptFontSize - 2)}px` }}
            >
              {bookmarkNote}
            </p>
          </div>
        )}
      </div>

      {/* Hover actions: edit, hide, restore, bookmark: at the right edge on hover or keyboard focus */}
      {(canBookmark || (editing && !editingText)) && (
        <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {editing && !editingText && !showingOriginal && (
            <>
              {startEditing && (
                <RowAction label={t("row.editLine")} help={t("help.editLine")} onClick={startEditing}>
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                </RowAction>
              )}
              {changed && (
                <RowAction label={t("row.restoreLine")} help={t("help.restoreLine")} onClick={() => editing.onRestore(segment)}>
                  <Undo2 className="h-3 w-3" aria-hidden="true" />
                </RowAction>
              )}
              <RowAction label={t("row.removeLine")} help={t("help.removeLine")} onClick={() => editing.onHide(segment)}>
                <EyeOff className="h-3 w-3" aria-hidden="true" />
              </RowAction>
            </>
          )}
          {canBookmark && (
            <ActionTip
              name={isBookmarked ? t("row.bookmarkRemove") : t("row.bookmarkAdd")}
              effect={isBookmarked ? t("help.bookmarkRemove") : t("help.bookmarkAdd")}
            >
              <button
                onClick={(e) => { e.stopPropagation(); onToggleBookmark(segment.id); }}
                className="rounded p-0.5 hover:bg-accent/50 transition-colors cursor-pointer"
                aria-label={isBookmarked ? t("row.bookmarkRemove") : t("row.bookmarkAdd")}
              >
                <BookmarkIcon className={`h-3 w-3 ${isBookmarked ? "fill-primary text-primary" : "text-muted-foreground/40"}`} />
              </button>
            </ActionTip>
          )}
        </div>
      )}

      {/* Hover-mode translation tooltip (own state: mouse moves re-render only the tooltip) */}
      {translation && translationDisplayMode === "hover" && (
        <HoverTranslationTooltip
          anchorRef={rowRef}
          translation={translation}
          fontSize={translationFontSize}
          color={translationTextColor}
        />
      )}
    </div>
  );
}

export const TranscriptRow = memo(TranscriptRowImpl);

// ── Edited lines ──

function RowAction({ label, help, onClick, children }: { label: string; help: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <ActionTip name={label} effect={help}>
      <button
        type="button"
        aria-label={label}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        className="ui-focus ui-r-md rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        {children}
      </button>
    </ActionTip>
  );
}

function RowChip({ children }: { children: React.ReactNode }) {
  return <span className="ml-2 rounded-md border border-border px-1.5 py-px align-middle text-[10px] font-medium text-muted-foreground">{children}</span>;
}

/** The small mark after an edited line; the original is in its tooltip (and read out by a screen reader). */
function EditedMarker({ tip, label, mark }: { tip: string; label: string; mark?: string }) {
  const t = useT("meetingTranscript");
  return (
    <Tooltip content={<span className="whitespace-pre-wrap">{tip}</span>}>
      <button
        type="button"
        data-testid="edited-marker"
        aria-label={`${label} ${tip}`}
        onClick={(e) => e.stopPropagation()}
        className="ui-focus ui-r-md ml-1.5 inline-flex items-center gap-0.5 rounded-md px-1 py-px align-middle text-[10px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
        {mark ?? t("row.editedMark")}
      </button>
    </Tooltip>
  );
}

/**
 * The text of an edited line with the words that were changed or added marked: a dotted underline (the
 * mark is never colour alone) on a quiet fill. Words taken out are in the tooltip's original.
 */
export function EditedWords({ original, text }: { original: string; text: string }) {
  const { right } = diffWords(original, text);
  return (
    <>
      {right.map((word, i) => (
        <span key={i}>
          {i > 0 && " "}
          {word.kind === "same" ? (
            word.text
          ) : (
            <mark data-edit-kind={word.kind} className="rounded-sm bg-warning/15 px-px text-inherit underline decoration-dotted decoration-2 underline-offset-[3px]">
              {word.text}
            </mark>
          )}
        </span>
      ))}
    </>
  );
}

/**
 * The line as text to change. Enter saves, Escape leaves it as it was, Shift+Enter starts a new line;
 * leaving the box saves too, so a click elsewhere never loses what was typed.
 */
function LineEditor({
  initial,
  fontSize,
  lines,
  onSave,
  onCancel,
}: {
  initial: string;
  fontSize: number;
  lines: number;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const t = useT("meetingTranscript");
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const done = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  // Grows with what is typed.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (save) onSave(value);
    else onCancel();
  };

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <textarea
        ref={ref}
        value={value}
        rows={1}
        aria-label={t("row.editLine")}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            finish(true);
          } else if (e.key === "Escape") {
            e.preventDefault();
            finish(false);
          }
        }}
        style={{ fontSize: `${fontSize}px` }}
        className="ui-focus ui-r-md block w-full resize-none rounded-md border border-input bg-background px-2 py-1 leading-relaxed text-foreground"
      />
      <p className="mt-1 text-[11px] text-muted-foreground">
        {lines > 1 ? t("row.editorHintMerged", { count: lines }) : t("row.editorHint")}
      </p>
    </div>
  );
}

// ── Who said this line (a saved meeting) ──

function SpeakerPicker({
  tools,
  row,
  anchorRef,
  speakerLabel,
  onClose,
  onRename,
}: {
  tools: RowSpeakerTools;
  row: MergedSegment;
  anchorRef: React.RefObject<Element | null>;
  speakerLabel: string;
  onClose: () => void;
  onRename?: () => void;
}) {
  const current = tools.personOf(row);
  return (
    <PastLineSpeakerPopover
      open
      onClose={onClose}
      anchorRef={anchorRef}
      people={tools.people().filter((p) => p.key !== current)}
      currentKey={current}
      currentName={speakerLabel}
      totalCount={tools.countOf(current)}
      rowCount={row.removed ? 0 : row.mergedCount}
      onMoveRow={(target) => tools.moveRow(row, target)}
      onMoveAll={(target) => tools.moveAll(current, target)}
      onRename={onRename}
    />
  );
}

// ── Remote speaker name (click to rename) ──

function SpeakerNameEditor({
  speakerKey,
  label,
  colorClass,
  colorHex,
  onRename,
  startOpen = false,
  onDone,
}: {
  speakerKey: string;
  label: string;
  colorClass: string;
  colorHex?: string;
  onRename: (speakerKey: string, name: string) => void;
  /** Starts with the name box open (the "who said this?" popover's Rename). */
  startOpen?: boolean;
  /** The box was closed (saved or left). */
  onDone?: () => void;
}) {
  const t = useT("meetingTranscript");
  const mode = useIsLight() ? "light" : "dark";
  const [editing, setEditing] = useState(startOpen);
  const [value, setValue] = useState(label);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const commit = () => {
    const trimmed = value.trim();
    if (!cancelledRef.current && trimmed && trimmed !== label) onRename(speakerKey, trimmed);
    cancelledRef.current = false;
    setEditing(false);
    onDone?.();
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={value}
        aria-label={t("row.speakerName")}
        maxLength={40}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            cancelledRef.current = true;
            setEditing(false);
            onDone?.();
          }
        }}
        className="shrink-0 w-24 rounded bg-foreground/5 border border-input px-1 py-0 text-xs font-bold outline-none focus:border-ring"
        style={colorHex ? { color: readableOn(colorHex, mode) } : undefined}
      />
    );
  }

  return (
    <ActionTip name={t("row.renameSpeaker")} effect={t("help.renameSpeaker")}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          cancelledRef.current = false;
          setValue(label);
          setEditing(true);
        }}
        className={`shrink-0 pt-0.5 text-xs font-bold cursor-text decoration-dotted underline-offset-2 hover:underline ${colorClass}`}
        style={colorHex ? { color: readableOn(colorHex, mode) } : undefined}
      >
        {label}
      </button>
    </ActionTip>
  );
}

// ── Hover translation tooltip ──

function HoverTranslationTooltip({
  anchorRef,
  translation,
  fontSize,
  color,
}: {
  /** The row element; attached before this component's effects run. */
  anchorRef: React.RefObject<HTMLElement | null>;
  translation: TranslationResult;
  fontSize: number;
  color: string;
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    let latest = { x: 0, y: 0 };
    const onMove = (e: MouseEvent) => {
      latest = { x: e.clientX, y: e.clientY };
      if (frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        setPos(latest);
      });
    };
    const onLeave = () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      setPos(null);
    };
    anchor.addEventListener("mousemove", onMove);
    anchor.addEventListener("mouseleave", onLeave);
    return () => {
      anchor.removeEventListener("mousemove", onMove);
      anchor.removeEventListener("mouseleave", onLeave);
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [anchorRef]);

  if (!pos) return null;

  return createPortal(
    <div
      className="dark fixed z-[9999] max-w-[420px] rounded-lg border border-white/15 px-3.5 py-2.5 text-foreground shadow-2xl pointer-events-none"
      style={{
        backgroundColor: "#1a1a2e",
        left: `${Math.min(pos.x + 16, window.innerWidth - 440)}px`,
        top: `${Math.max(8, pos.y - 90)}px`,
      }}
    >
      <p style={{ fontSize: `${fontSize + 1}px`, color }} className="leading-[1.6]">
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
    document.body,
  );
}

// ── Text highlighting ──

function highlightText(text: string, query: string, offsets: number[], isActive: boolean): React.ReactNode {
  if (!query || offsets.length === 0) return text;
  const needle = query.toLowerCase();
  const parts: React.ReactNode[] = [];
  let lastEnd = 0;
  const sorted = [...offsets].sort((a, b) => a - b);
  for (const offset of sorted) {
    if (offset > lastEnd) parts.push(text.slice(lastEnd, offset));
    parts.push(
      <mark key={offset} className={`rounded px-0.5 ${isActive ? "bg-highlight/40 text-highlight" : "bg-highlight/20 text-highlight/70"}`}>
        {text.slice(offset, offset + needle.length)}
      </mark>
    );
    lastEnd = offset + needle.length;
  }
  if (lastEnd < text.length) parts.push(text.slice(lastEnd));
  return <>{parts}</>;
}
