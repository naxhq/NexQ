import { BookOpen, FileText, Folder, Mic, type LucideIcon } from "lucide-react";
import type { BriefSource, PassageKind } from "../lib/types";

/** The only kinds of passage the brief searches, so the only sources it can cite. */
const KINDS: readonly PassageKind[] = ["transcript", "document", "folder", "talking_point"];

/** Where a source sits in the colour and wording of the panel. */
export type SourceTone = "meeting" | "document" | "folder" | "point";

export interface SourceLook {
  tone: SourceTone;
  Icon: LucideIcon;
  /** Key under `liveBrief:source.kind`. */
  kindKey: "meeting" | "document" | "folder" | "talkingPoint";
}

const LOOKS: Record<PassageKind, SourceLook> = {
  transcript: { tone: "meeting", Icon: Mic, kindKey: "meeting" },
  document: { tone: "document", Icon: FileText, kindKey: "document" },
  folder: { tone: "folder", Icon: Folder, kindKey: "folder" },
  talking_point: { tone: "point", Icon: BookOpen, kindKey: "talkingPoint" },
};

/** The look of a fact with no usable source (it is still a fact from the workspace). */
export const NO_SOURCE_LOOK: SourceLook = { tone: "document", Icon: FileText, kindKey: "document" };

export function lookOf(src: BriefSource | undefined): SourceLook {
  return src && KINDS.includes(src.kind) ? LOOKS[src.kind] : NO_SOURCE_LOOK;
}

/**
 * A source that something can be opened from: a known kind and the id of the thing.
 * Anything else (an empty id, a kind the app does not know) is shown as a label, never as a button.
 */
export function isOpenable(src: BriefSource | undefined): src is BriefSource {
  return !!src && KINDS.includes(src.kind) && typeof src.ref_id === "string" && src.ref_id.trim() !== "";
}

/** The `liveBrief:source.opens.*` key that says what a click does for this source. */
export function opensKey(src: BriefSource): "meetingAt" | "meeting" | "document" | "file" | "folder" | "talkingPoint" {
  switch (src.kind) {
    case "transcript":
      return typeof src.start_ms === "number" && src.start_ms >= 0 ? "meetingAt" : "meeting";
    case "document":
      return "document";
    case "folder":
      return src.sub_ref ? "file" : "folder";
    default:
      return "talkingPoint";
  }
}

/** A fact's text cut for the brief ends with an ellipsis; the rest is in its source. */
export function wasCut(text: string): boolean {
  return text.trimEnd().endsWith("…");
}

const FIGURE = /([$€£¥]\s?\d[\d.,:/]*%?|\d[\d.,:/]*\s?%|\d[\d.,:/]*)/g;

/** A line split into plain runs and figures (amounts, dates, percentages), so the figures can stand out. Text only, never markup. */
export function splitFigures(text: string): Array<{ text: string; figure: boolean }> {
  const out: Array<{ text: string; figure: boolean }> = [];
  let last = 0;
  for (const m of text.matchAll(FIGURE)) {
    const at = m.index ?? 0;
    const hit = m[0].replace(/[.,:/]+$/, "");
    if (at > last) out.push({ text: text.slice(last, at), figure: false });
    out.push({ text: hit, figure: true });
    last = at + hit.length;
  }
  if (last < text.length) out.push({ text: text.slice(last), figure: false });
  return out;
}
