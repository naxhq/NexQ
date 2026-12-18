// Which summary prompt a finished meeting's summary is written with: the one of the meeting's own scenario.
import type { ScenarioTemplate } from "./types";
import { getScenarioById } from "./scenarios";
import { LEGACY_BUILT_IN_SUMMARY_PROMPTS, LEGACY_CUSTOM_SUMMARY_STARTER } from "./legacyScenarioPrompts";

/** An old built-in text, word for word (a clone made before the summary used it), becomes the current text of its scenario. */
function currentText(text: string): string {
  for (const [id, old] of Object.entries(LEGACY_BUILT_IN_SUMMARY_PROMPTS)) {
    if (old.trim() === text) return getScenarioById(id)?.summary_prompt.trim() || text;
  }
  return text;
}

/**
 * The summary prompt of a meeting's scenario: a custom scenario by id, else a built-in one with the person's
 * edits on top. Nothing (so the standard summary) for a missing, unknown or deleted scenario and for a blank
 * prompt, and for the unedited built-in Team Meeting text (the standard summary). Saved settings are read, never rewritten.
 */
export function scenarioSummaryPrompt(
  scenarioId: string | null | undefined,
  customScenarios: readonly Pick<ScenarioTemplate, "id" | "summary_prompt">[],
  overrides: Readonly<Record<string, Partial<ScenarioTemplate> | undefined>>,
): string | undefined {
  if (!scenarioId) return undefined;
  const custom = customScenarios.find((s) => s.id === scenarioId);
  let text: unknown;
  if (custom) {
    text = custom.summary_prompt;
  } else {
    const builtIn = getScenarioById(scenarioId);
    if (!builtIn) return undefined;
    const edited = overrides[scenarioId]?.summary_prompt;
    text = typeof edited === "string" ? edited : builtIn.summary_prompt;
  }
  if (typeof text !== "string") return undefined;
  const trimmed = text.trim();
  // The starter of old new custom scenarios was nobody's own text: the standard summary.
  if (!trimmed || trimmed === LEGACY_CUSTOM_SUMMARY_STARTER) return undefined;
  const resolved = currentText(trimmed);
  // The built-in Team Meeting text is the standard summary: the standard prompt itself is sent, as it was before scenarios.
  if (resolved === getScenarioById("team_meeting")?.summary_prompt.trim()) return undefined;
  return resolved;
}
