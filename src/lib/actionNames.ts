// How an AI action's name is shown. The built-in actions are saved in the user's config with their
// English names ("Say", "F/U"...), and what is saved never changes. The name on screen follows the
// interface language only while the saved name is still the built-in's own English default; once the
// user has typed a name of their own (or the action is a custom one), that text is shown as typed.

import type { TFunction } from "i18next";
import type { ActionConfig, IntelligenceMode } from "./types";
import { getModeLabel } from "./utils";

/** The names the built-in actions were created with (the same as createDefaultConfigs in aiActionsStore). */
export const BUILT_IN_ACTION_NAMES: Readonly<Record<string, string>> = {
  Assist: "Assist",
  WhatToSay: "Say",
  Shorten: "Short",
  FollowUp: "F/U",
  Recap: "Recap",
  AskQuestion: "Ask",
};

/** Every mode that has a catalog name (the built-ins above and the background ones that fill the logs). */
const MODES_WITH_NAME = new Set([
  ...Object.keys(BUILT_IN_ACTION_NAMES),
  "MeetingSummary",
  "ActionItemsExtraction",
  "BookmarkSuggestions",
  "MeetingAsk",
]);

/**
 * The name to show for an action: the catalog's name for a built-in whose saved name is still its
 * English default, the saved name as typed for anything else.
 */
export function actionDisplayName(action: Pick<ActionConfig, "mode" | "name" | "isBuiltIn">, t: TFunction): string {
  if (action.isBuiltIn && BUILT_IN_ACTION_NAMES[action.mode] === action.name) {
    return t(`common:actionNames.${action.mode}`);
  }
  return action.name;
}

/**
 * The name of an action known only by its mode (a past answer, a log row): the catalog's name for the
 * built-in and background modes, empty for anything else (a custom action: see pastActionName). A rename
 * is not applied here.
 */
export function modeDisplayName(mode: string, t: TFunction): string {
  return MODES_WITH_NAME.has(mode) ? t(`common:actionNames.${mode}`) : (getModeLabel(mode as IntelligenceMode) ?? "");
}

/**
 * The name the live action row shows for `mode`: the saved action's display name, else the mode's own
 * name. The same choice as `actionLabel` in userAction.ts, but translated.
 */
export function actionNameForMode(actions: Record<string, ActionConfig>, mode: string, t: TFunction): string {
  const cfg = actions[mode] ?? Object.values(actions).find((a) => a.mode === mode);
  return (cfg?.name ? actionDisplayName(cfg, t) : "") || modeDisplayName(mode, t) || mode;
}

/**
 * The name for a past answer or log row: the catalog's name for a built-in mode (a rename is not
 * applied to history), a custom action's own name, and "Custom action" for one that was deleted.
 * Never the raw key ("custom_1735...") and never empty.
 */
export function pastActionName(actions: Record<string, ActionConfig>, mode: string, t: TFunction): string {
  if (MODES_WITH_NAME.has(mode)) return modeDisplayName(mode, t);
  const cfg = actions[mode] ?? Object.values(actions).find((a) => a.mode === mode);
  return (cfg?.name ? actionDisplayName(cfg, t) : "") || t("common:actionNames.custom");
}
