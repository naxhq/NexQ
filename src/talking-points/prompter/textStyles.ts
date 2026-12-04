import type { TextStyleId } from "../../stores/talkingPointsStore";
import i18n from "../../i18n";

/**
 * The style presets for the line states: what is left (ahead), what you scrolled past (past),
 * the line you are on (current) and what you said (said / autosaid). The CSS for each lives in
 * talkingPoints.css under `.tp-read[data-style="<id>"]`. Classic is the look from before presets.
 */
export interface TextStylePreset {
  id: TextStyleId;
}

export const TEXT_STYLES: readonly TextStylePreset[] = [
  { id: "classic" },
  { id: "checked" },
  { id: "highlight" },
  { id: "focus" },
  { id: "contrast" },
];

/** The preset's name, in the current language. */
export function textStyleName(id: TextStyleId): string {
  switch (id) {
    case "checked":
      return i18n.t("talkingPoints:textStyle.checked.name");
    case "highlight":
      return i18n.t("talkingPoints:textStyle.highlight.name");
    case "focus":
      return i18n.t("talkingPoints:textStyle.focus.name");
    case "contrast":
      return i18n.t("talkingPoints:textStyle.contrast.name");
    default:
      return i18n.t("talkingPoints:textStyle.classic.name");
  }
}

/** One plain line under the name. */
export function textStyleBlurb(id: TextStyleId): string {
  switch (id) {
    case "checked":
      return i18n.t("talkingPoints:textStyle.checked.blurb");
    case "highlight":
      return i18n.t("talkingPoints:textStyle.highlight.blurb");
    case "focus":
      return i18n.t("talkingPoints:textStyle.focus.blurb");
    case "contrast":
      return i18n.t("talkingPoints:textStyle.contrast.blurb");
    default:
      return i18n.t("talkingPoints:textStyle.classic.blurb");
  }
}

/** The line states a preview walks through, one frame after another. */
export type PreviewState = "current" | "ahead" | "past" | "said";
/** The four sample lines of a preview, in the current language. */
export function previewLines(): readonly string[] {
  return [
    i18n.t("talkingPoints:textStyle.preview.line1"),
    i18n.t("talkingPoints:textStyle.preview.line2"),
    i18n.t("talkingPoints:textStyle.preview.line3"),
    i18n.t("talkingPoints:textStyle.preview.line4"),
  ];
}
/** Frames of the animated preview: a state for each line. The still frame (index 2) shows all four states. */
export const PREVIEW_FRAMES: readonly (readonly PreviewState[])[] = [
  ["current", "ahead", "ahead", "ahead"],
  ["said", "current", "ahead", "ahead"],
  ["said", "past", "current", "ahead"],
  ["said", "said", "past", "current"],
];
export const STILL_FRAME = 2;
export const FRAME_MS = 1100;
