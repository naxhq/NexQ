// How the names NexQ gives things itself are shown. They are saved in English ("You", "Speaker 2",
// "General") and what is saved never changes: not in the database, not in an export, not in the
// context an AI model or an MCP client reads. On screen the name follows the interface language only
// while the saved name is still that English default; once the user has typed a name of their own,
// that text is shown as typed. Same rule as actionDisplayName (the AI actions) and noteDisplayTitle.
//
// Rename fields start with the shown name and compare against it, so submitting the unchanged
// translated name saves nothing.

import type { TFunction } from "i18next";
import type { Speaker } from "./types";
import { defaultRemoteSpeakerName } from "./speakerLabels";

/** The names the three built-in speakers are saved with (the same as the speaker store's defaults). */
export const FIXED_SPEAKER_NAMES = { you: "You", them: "Them", room: "Room" } as const;
type FixedSpeakerId = keyof typeof FIXED_SPEAKER_NAMES;

/** The name the General workspace is created with (src-tauri/src/db/workspace_migrations.rs). */
export const DEFAULT_WORKSPACE_NAME = "General";
/** The id of the default workspace (GENERAL_ID in workspaceStore, repeated here so speaker code does not load the store). */
const DEFAULT_WORKSPACE_ID = "general";

const REMOTE_DEFAULT = /^Speaker (\d+)$/;

/**
 * The name to show for a speaker: the catalog's text for a built-in speaker (You, Them, Room) or a
 * numbered one ("Speaker 2") that still has its saved English default, the saved name as typed for
 * anything else. Pass the speaker's id when it is known, so a person who was renamed to "You" is not
 * mistaken for the built-in one. `isSelf` is true for a speaker memory matched with the person "You".
 */
export function speakerDisplayName(name: string, t: TFunction, id?: string, isSelf?: boolean): string {
  // A speaker matched with the person "You" (the user's own voice in a room) is "You" in the interface language.
  if (isSelf) return t("audio:party.you");
  const fixedId = (Object.keys(FIXED_SPEAKER_NAMES) as FixedSpeakerId[]).find((k) => FIXED_SPEAKER_NAMES[k] === name);
  if (fixedId && (id === undefined || id === fixedId)) return t(`audio:party.${fixedId}`);
  const numbered = REMOTE_DEFAULT.exec(name);
  if (numbered) return t("audio:party.speakerN", { n: Number(numbered[1]) });
  return name;
}

/** A tagged remote voice ("S2") nobody renamed: "Speaker 2" in the UI language. */
export function remoteSpeakerDisplayName(tag: string, t: TFunction): string {
  return speakerDisplayName(defaultRemoteSpeakerName(tag), t);
}

/**
 * The label of a transcript line's speaker side, in the UI language. `getSpeakerLabel` in utils.ts is
 * the English twin that exports and AI context keep.
 */
export function speakerSideDisplayLabel(speaker: Speaker, t: TFunction): string {
  switch (speaker) {
    case "User":
      return t("audio:party.you");
    case "Them":
    case "Interviewer": // older meetings called the other side Interviewer
      return t("audio:party.them");
    default:
      return speaker || "Unknown";
  }
}

/**
 * The name to show for a workspace: the catalog's text for the default workspace while it is still
 * named "General", the saved name as typed for anything else.
 */
export function workspaceDisplayName(workspace: { id: string; name: string }, t: TFunction): string {
  return workspace.id === DEFAULT_WORKSPACE_ID && workspace.name === DEFAULT_WORKSPACE_NAME ? t("workspace:chip.general") : workspace.name;
}
