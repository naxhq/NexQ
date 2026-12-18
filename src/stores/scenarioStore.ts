import { useMemo } from "react";
import { create } from "zustand";
import { load, Store } from "@tauri-apps/plugin-store";
import type { AIScenario, ScenarioTemplate } from "../lib/types";
import { BUILT_IN_SCENARIOS, getScenarioById } from "../lib/scenarios";
import { scenarioSummaryPrompt } from "../lib/scenarioSummary";
import i18n from "../i18n";

const STORE_FILE = "config.json";

/**
 * The saved key of the Active Scenario of Settings. It is not "activeScenarioId": up to v3.9.5 every meeting start wrote
 * its scenario there, so after an update that key holds the last meeting's scenario, not a pick. It is never read or
 * written any more; a config with only the old key means Team Meeting until a scenario is picked.
 */
const PICK_KEY = "defaultScenarioId";

// Lazy singleton for Tauri plugin-store (shared with configStore)
let storeInstance: Store | null = null;

async function getStore(): Promise<Store> {
  if (!storeInstance) {
    storeInstance = await load(STORE_FILE, { autoSave: true, defaults: {} });
  }
  return storeInstance;
}

async function persistValue(key: string, value: unknown): Promise<void> {
  try {
    const store = await getStore();
    await store.set(key, value);
  } catch (err) {
    console.error(`[scenarioStore] Failed to persist "${key}":`, err);
  }
}

/** The prompts a scenario has (a saved config of an older version may hold a "question_detection_prompt" too: it is ignored). */
export const SCENARIO_PROMPT_FIELDS = ["system_prompt", "summary_prompt"] as const;
export type ScenarioPromptField = (typeof SCENARIO_PROMPT_FIELDS)[number];

/** A built-in scenario the person has edited: one of its prompts is overridden. A leftover field of an older version does not count. */
export function isScenarioModified(overrides: Partial<ScenarioTemplate> | undefined): boolean {
  return !!overrides && SCENARIO_PROMPT_FIELDS.some((field) => field in overrides);
}

/**
 * The scenario with this id as the person has it: a custom one, else a built-in one with their edits on top,
 * else Team Meeting (a deleted custom scenario). The scenario of a meeting is looked up by its own id with this,
 * never through the Active Scenario of Settings.
 */
export function scenarioTemplateById(
  id: string | null | undefined,
  customScenarios: readonly ScenarioTemplate[],
  scenarioOverrides: Readonly<Record<string, Partial<ScenarioTemplate> | undefined>>,
): ScenarioTemplate {
  const custom = customScenarios.find((s) => s.id === id);
  if (custom) return custom;
  const builtIn = id ? getScenarioById(id) : undefined;
  if (!builtIn) return BUILT_IN_SCENARIOS[0];
  const overrides = scenarioOverrides[builtIn.id];
  return overrides ? { ...builtIn, ...overrides } : builtIn;
}

interface ScenarioState {
  activeScenarioId: AIScenario;
  customScenarios: ScenarioTemplate[];
  scenarioOverrides: Record<string, Partial<ScenarioTemplate>>;

  // Actions
  setActiveScenario: (id: AIScenario) => void;
  getActiveTemplate: () => ScenarioTemplate;
  /** `id` if that scenario still exists, otherwise Team Meeting (custom ones can be deleted). */
  resolveScenario: (id: AIScenario) => AIScenario;
  updatePrompt: (
    scenarioId: string,
    field: ScenarioPromptField,
    value: string
  ) => void;
  resetScenarioOverrides: (scenarioId: string) => void;
  /** Puts one prompt of a built-in scenario back to the original; its other edits stay. */
  resetScenarioPrompt: (scenarioId: string, field: ScenarioPromptField) => void;
  createCustomScenario: (template: ScenarioTemplate) => void;
  updateCustomScenario: (template: ScenarioTemplate) => void;
  deleteCustomScenario: (id: string) => void;
  cloneScenario: (sourceId: string, newName: string) => ScenarioTemplate | null;

  // Persistence
  loadScenarioConfig: () => Promise<void>;
}

export const useScenarioStore = create<ScenarioState>((set, get) => ({
  activeScenarioId: "team_meeting",
  customScenarios: [],
  scenarioOverrides: {},

  setActiveScenario: (id) => {
    set({ activeScenarioId: id });
    persistValue(PICK_KEY, id);
  },

  getActiveTemplate: () => {
    const { activeScenarioId, customScenarios, scenarioOverrides } = get();
    return scenarioTemplateById(activeScenarioId, customScenarios, scenarioOverrides);
  },

  resolveScenario: (id) =>
    getScenarioById(id) || get().customScenarios.some((s) => s.id === id) ? id : "team_meeting",

  updatePrompt: (scenarioId, field, value) => {
    set((s) => {
      const existing = s.scenarioOverrides[scenarioId] ?? {};
      const updated = {
        ...s.scenarioOverrides,
        [scenarioId]: { ...existing, [field]: value },
      };
      persistValue("scenarioOverrides", updated);
      return { scenarioOverrides: updated };
    });
  },

  resetScenarioOverrides: (scenarioId) => {
    set((s) => {
      const updated = { ...s.scenarioOverrides };
      delete updated[scenarioId];
      persistValue("scenarioOverrides", updated);
      return { scenarioOverrides: updated };
    });
  },

  resetScenarioPrompt: (scenarioId, field) => {
    set((s) => {
      const existing = s.scenarioOverrides[scenarioId];
      if (!existing || !(field in existing)) return s;
      const { [field]: _removed, ...rest } = existing;
      const updated = { ...s.scenarioOverrides };
      // Nothing of the person's is left (a leftover field of an older version is not an edit): no entry.
      if (isScenarioModified(rest)) updated[scenarioId] = rest;
      else delete updated[scenarioId];
      persistValue("scenarioOverrides", updated);
      return { scenarioOverrides: updated };
    });
  },

  createCustomScenario: (template) => {
    set((s) => {
      const updated = [...s.customScenarios, template];
      persistValue("customScenarios", updated);
      return { customScenarios: updated };
    });
  },

  updateCustomScenario: (template) => {
    set((s) => {
      const updated = s.customScenarios.map((c) => (c.id === template.id ? template : c));
      persistValue("customScenarios", updated);
      return { customScenarios: updated };
    });
  },

  deleteCustomScenario: (id) => {
    set((s) => {
      const updated = s.customScenarios.filter((sc) => sc.id !== id);
      persistValue("customScenarios", updated);
      // If deleting active scenario, fall back to team_meeting
      const activeId = s.activeScenarioId === id ? "team_meeting" : s.activeScenarioId;
      if (activeId !== s.activeScenarioId) {
        persistValue(PICK_KEY, activeId);
      }
      return { customScenarios: updated, activeScenarioId: activeId };
    });
  },

  cloneScenario: (sourceId, newName) => {
    const state = get();

    // Find source: check custom first, then built-in
    const source =
      state.customScenarios.find((s) => s.id === sourceId) ??
      getScenarioById(sourceId);

    if (!source) return null;

    // Apply overrides for built-ins before cloning
    const overrides = state.scenarioOverrides[sourceId];
    const base = overrides ? { ...source, ...overrides } : source;

    const cloned: ScenarioTemplate = {
      ...base,
      id: `custom_${Date.now()}`,
      name: newName,
      is_custom: true,
    };

    const updated = [...state.customScenarios, cloned];
    set({ customScenarios: updated });
    persistValue("customScenarios", updated);

    return cloned;
  },

  loadScenarioConfig: async () => {
    try {
      const store = await getStore();

      const activeScenarioId = await store.get<AIScenario>(PICK_KEY);
      const customScenarios = await store.get<ScenarioTemplate[]>("customScenarios");
      const scenarioOverrides = await store.get<Record<string, Partial<ScenarioTemplate>>>("scenarioOverrides");

      set((s) => ({
        ...s,
        ...(activeScenarioId != null && { activeScenarioId }),
        ...(customScenarios != null && { customScenarios }),
        ...(scenarioOverrides != null && { scenarioOverrides }),
      }));

      console.log("[scenarioStore] Scenario config loaded");
    } catch (err) {
      console.error("[scenarioStore] Failed to load scenario config:", err);
    }
  },
}));

/**
 * Cross-window sync: when another window saves scenarios, update this window's
 * copy, so an edit here can't overwrite them with old ones. The pick (Active Scenario of Settings) is followed
 * in every window: it is only the default of the next start, never the running meeting's scenario (that is the
 * meeting's own `aiScenario`), so a pick made in the meeting window's Settings reaches the launcher.
 */
export async function watchSavedScenarios(): Promise<() => void> {
  const store = await getStore();
  const stop = await Promise.all([
    store.onKeyChange<ScenarioTemplate[]>("customScenarios", (value) => {
      useScenarioStore.setState({ customScenarios: value ?? [] });
    }),
    store.onKeyChange<ScenarioState["scenarioOverrides"]>("scenarioOverrides", (value) => {
      useScenarioStore.setState({ scenarioOverrides: value ?? {} });
    }),
    store.onKeyChange<AIScenario>(PICK_KEY, (value) => {
      useScenarioStore.setState({ activeScenarioId: value ?? "team_meeting" });
    }),
  ]);
  return () => stop.forEach((fn) => fn());
}

/**
 * The summary prompt of the scenario a meeting was held with, as the scenarios are now (read when the summary
 * starts). Undefined when there is none to use: the standard summary then.
 */
export function summaryPromptForMeeting(aiScenario: string | null | undefined): string | undefined {
  const { customScenarios, scenarioOverrides } = useScenarioStore.getState();
  return scenarioSummaryPrompt(aiScenario, customScenarios, scenarioOverrides);
}

/** The scenarios a meeting can use, in the order the pickers list them. */
export function useMeetingScenarios(): ScenarioTemplate[] {
  const customScenarios = useScenarioStore((s) => s.customScenarios);
  return useMemo(() => [...BUILT_IN_SCENARIOS, ...customScenarios], [customScenarios]);
}

/** How a saved meeting's scenario reads: "team meeting", or a custom scenario's name. */
export function scenarioLabel(id: string, customScenarios: ScenarioTemplate[]): string {
  if (!id.startsWith("custom_")) return id.replace(/_/g, " ");
  return customScenarios.find((s) => s.id === id)?.name ?? "custom scenario";
}

/** A meeting's scenario as the UI names it: the built-in's translated name, or a custom scenario's own name. */
export function scenarioDisplayName(id: string, customScenarios: ScenarioTemplate[]): string {
  const name = getScenarioById(id)?.name ?? customScenarios.find((s) => s.id === id)?.name;
  if (name) return name;
  // A custom scenario that was deleted: never show its internal id.
  return id.startsWith("custom_") ? i18n.t("workspace:header.customScenario") : id.replace(/_/g, " ");
}
