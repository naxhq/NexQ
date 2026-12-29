// Picking transcript lines in the overlay and asking the assistant about them.
//
// The picked lines are sent by id (never as text): the backend looks them up in
// the transcript snapshot and puts them in the prompt as fenced quoted data
// (src-tauri/src/intelligence/selection.rs). Nothing here builds prompt text.

import { mergeConsecutiveSegments, type MergedSegment } from "./mergeSegments";
import type { SelectionAbout, TranscriptSegment } from "./types";
import { runYourAction } from "./autoAnswer";
import { useTranscriptStore } from "../stores/transcriptStore";
import { showToast, useToastStore } from "../stores/toastStore";
import i18n from "../i18n";

/** Most transcript lines one request carries. Mirrors `MAX_SELECTED_LINES` in intelligence/selection.rs. */
export const MAX_SELECTED_LINES = 40;
/** Most characters of picked text one request carries. Mirrors `MAX_SELECTED_CHARS` in intelligence/selection.rs. */
export const MAX_SELECTED_CHARS = 8000;

/** The actions that take picked lines as their subject (the others work on the meeting or the last answer). */
export const SELECTION_MODES = ["Assist", "WhatToSay", "FollowUp"] as const;

/** A line you can pick: final, and not growing with words still being transcribed. */
export function isPickable(segment: TranscriptSegment): boolean {
  return !segment.hidden && segment.is_final && segment.pending_text === undefined && segment.text.trim().length > 0;
}

/** The segment ids behind one bubble (a bubble can merge several lines). */
export function bubbleIds(bubble: TranscriptSegment): string[] {
  const merged = (bubble as Partial<MergedSegment>).originalIds;
  return merged && merged.length > 0 ? merged : [bubble.id];
}

/**
 * The bubbles the transcript shows. Consecutive lines of one speaker merge, but
 * never across the edge of the selection, so words that arrive later cannot
 * silently join a highlighted bubble. Interim lines stay at the end, on their own.
 */
export function transcriptBubbles(segments: TranscriptSegment[], selectedIds: readonly string[]): TranscriptSegment[] {
  const finals = segments.filter((s) => s.is_final && !s.hidden);
  const interims = segments.filter((s) => !s.is_final && !s.hidden);
  const selected = new Set(selectedIds);
  const runs: TranscriptSegment[][] = [];
  for (const segment of finals) {
    const last = runs[runs.length - 1];
    if (last && selected.has(last[0].id) === selected.has(segment.id)) last.push(segment);
    else runs.push([segment]);
  }
  return [...runs.flatMap((run) => mergeConsecutiveSegments(run)), ...interims];
}

/** How many bubbles the picked lines make up, as the user counts them. */
export function selectedBubbleCount(segments: TranscriptSegment[], selectedIds: readonly string[]): number {
  if (selectedIds.length === 0) return 0;
  const selected = new Set(selectedIds);
  return transcriptBubbles(segments, selectedIds).filter((b) => bubbleIds(b).some((id) => selected.has(id))).length;
}

/** "3 selected lines", "1 selected line" (a plural in the catalog, so each language uses its own forms). */
export function selectedLinesLabel(count: number): string {
  return i18n.t("app:selection.selectedLines", { count });
}

export type PickKind =
  /** Ctrl/Cmd-click or the select circle: add the bubble, or take it out when it is in. */
  | "toggle"
  /** Shift-click: from the last picked bubble to this one, replacing the selection. */
  | "range"
  /** Ctrl/Cmd+Shift-click: the same range, added to the selection. */
  | "add-range";

export interface PickResult {
  ids: string[];
  anchor: string | null;
  /** Why nothing changed: too many lines, or too much text. */
  refused: null | "lines" | "chars";
}

/** What picking a bubble does to the selection. Pure: the panel applies the result. */
export function pickBubble(args: {
  /** Every line of the transcript (to measure text). */
  segments: TranscriptSegment[];
  /** The bubbles on screen, in order. */
  bubbles: TranscriptSegment[];
  target: TranscriptSegment;
  selected: readonly string[];
  anchor: string | null;
  kind: PickKind;
}): PickResult {
  const { segments, bubbles, target, selected, anchor, kind } = args;
  const pickable = (id: string) => segments.some((s) => s.id === id && isPickable(s));
  let next: string[];
  let nextAnchor = anchor;

  if (kind === "toggle") {
    const ids = bubbleIds(target).filter(pickable);
    const allIn = ids.length > 0 && ids.every((id) => selected.includes(id));
    next = allIn ? selected.filter((id) => !ids.includes(id)) : [...selected, ...ids.filter((id) => !selected.includes(id))];
    nextAnchor = bubbleIds(target)[0];
  } else {
    const from = anchor ? bubbles.findIndex((b) => bubbleIds(b).includes(anchor)) : -1;
    const to = bubbles.findIndex((b) => b.id === target.id);
    const span = from >= 0 && to >= 0 ? bubbles.slice(Math.min(from, to), Math.max(from, to) + 1) : [target];
    const ids = span.flatMap(bubbleIds).filter(pickable);
    next = kind === "add-range" ? [...selected, ...ids.filter((id) => !selected.includes(id))] : ids;
    if (from < 0) nextAnchor = bubbleIds(target)[0];
  }
  next = [...new Set(next)];

  if (next.length > MAX_SELECTED_LINES) return { ids: [...selected], anchor, refused: "lines" };
  const textOf = new Map(segments.map((s) => [s.id, s.text.length]));
  const chars = next.reduce((sum, id) => sum + (textOf.get(id) ?? 0), 0);
  // One long line can never fit anyway: it is allowed alone, and cut on the way out.
  if (chars > MAX_SELECTED_CHARS && next.length > 1) return { ids: [...selected], anchor, refused: "chars" };
  return { ids: next, anchor: nextAnchor, refused: null };
}

const CAP_TOAST_KEY = "transcript-selection-cap";

/** The message for a refused pick. */
export function refusedMessage(refused: "lines" | "chars"): string {
  return refused === "lines"
    ? i18n.t("app:selection.tooManyLines", { max: MAX_SELECTED_LINES })
    : i18n.t("app:selection.tooMuchText");
}

/** Tells the user a pick was refused (one toast at a time). */
export function announceRefused(refused: "lines" | "chars"): void {
  useToastStore.getState().setKeyedToast(CAP_TOAST_KEY, refusedMessage(refused), "info");
}

/** The picked ids that can be sent: still in the transcript, final and not growing. */
export function sendableIds(segments: TranscriptSegment[], selectedIds: readonly string[]): string[] {
  const ok = new Set(segments.filter(isPickable).map((s) => s.id));
  return selectedIds.filter((id) => ok.has(id));
}

/**
 * Asks `mode` about the picked lines (with `typed`, the user's own question about them, when given).
 * The selection is handed over to the request and cleared; if the request cannot start it is put
 * back. Returns false when there was nothing to send.
 */
export function askAboutSelection(mode: string, opts: { typed?: string; onFailed?: (typed: string) => void } = {}): boolean {
  const transcript = useTranscriptStore.getState();
  const ids = sendableIds(transcript.segments, transcript.selectedSegmentIds);
  if (ids.length === 0) {
    if (transcript.selectedSegmentIds.length > 0) showToast(i18n.t("app:selection.stillTranscribing"), "info");
    return false;
  }
  const about: SelectionAbout = { segmentIds: ids, count: selectedBubbleCount(transcript.segments, ids) };
  const typed = opts.typed?.trim() || undefined;
  transcript.clearSelection();
  runYourAction(mode, typed, undefined, about).catch((err) => {
    showToast(typeof err === "string" && err ? err : err instanceof Error ? err.message : i18n.t("app:selection.generateFailed"), "error");
    // Nothing was asked: the lines (and the typed words) come back.
    const now = useTranscriptStore.getState();
    if (now.selectedSegmentIds.length === 0) now.setSelectedSegmentIds(ids);
    if (typed) opts.onFailed?.(typed);
  });
  return true;
}

/** The transcript lines (as drawn on screen) that hold any of `segmentIds`. */
function linesOnScreen(segmentIds: readonly string[]): HTMLElement[] {
  const wanted = new Set(segmentIds);
  return Array.from(document.querySelectorAll<HTMLElement>("[data-segment-ids]")).filter((el) =>
    (el.dataset.segmentIds ?? "").split(" ").some((id) => wanted.has(id)),
  );
}

const FLASH_MS = 1200;

/**
 * Scrolls the transcript back to the lines an answer was about and marks them for a moment.
 * False when they are not on screen (removed, or the transcript is not showing).
 */
export function revealSelection(segmentIds: readonly string[]): boolean {
  const lines = linesOnScreen(segmentIds);
  if (lines.length === 0) {
    showToast(i18n.t("app:selection.notOnScreen"), "info");
    return false;
  }
  // Reading older lines: the transcript stays where it is until you scroll back down.
  useTranscriptStore.getState().setAutoScroll(false);
  const calm = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  lines[0].scrollIntoView?.({ block: "center", behavior: calm ? "auto" : "smooth" });
  for (const line of lines) {
    line.classList.remove("transcript-line-flash");
    void line.offsetWidth; // restart the animation when the chip is pressed again
    line.classList.add("transcript-line-flash");
    window.setTimeout(() => line.classList.remove("transcript-line-flash"), FLASH_MS);
  }
  return true;
}
