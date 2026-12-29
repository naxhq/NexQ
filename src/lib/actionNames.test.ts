import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n, { pseudoize, setLanguage } from "../i18n";
import { actionDisplayName, actionNameForMode, BUILT_IN_ACTION_NAMES, modeDisplayName } from "./actionNames";
import type { ActionConfig, AllActionConfigs } from "./types";

const disk = vi.hoisted(() => ({ saved: undefined as unknown, writes: [] as string[] }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async () => disk.saved,
    set: async (key: string) => {
      disk.writes.push(key);
    },
    onKeyChange: async () => () => {},
  }),
}));
vi.mock("./ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ipc")>()),
  updateActionConfigs: vi.fn(() => Promise.resolve()),
  setCustomInstructions: vi.fn(() => Promise.resolve()),
}));

import { useAIActionsStore } from "../stores/aiActionsStore";

const t = i18n.t.bind(i18n);

const action = (over: Partial<ActionConfig>): ActionConfig => ({
  id: over.mode ?? "x",
  name: "x",
  mode: "x",
  visible: true,
  systemPrompt: "p",
  isDefaultPrompt: true,
  includeTranscript: true,
  includeRagChunks: false,
  includeCustomInstructions: true,
  includeDetectedQuestion: false,
  webSearch: false,
  transcriptWindowSeconds: null,
  ragTopK: null,
  temperature: null,
  isBuiltIn: false,
  ...over,
});

const ENGLISH = { Assist: "Assist", WhatToSay: "Say", Shorten: "Short", FollowUp: "F/U", Recap: "Recap", AskQuestion: "Ask" };

afterEach(async () => {
  await setLanguage("en");
});

describe("actionDisplayName", () => {
  it("shows an unchanged built-in from the catalog, the same text as before in English", () => {
    for (const [mode, name] of Object.entries(ENGLISH)) {
      expect(actionDisplayName(action({ mode, name, isBuiltIn: true }), t)).toBe(name);
    }
    expect(BUILT_IN_ACTION_NAMES).toEqual(ENGLISH);
  });

  it("translates an unchanged built-in when the language changes (the pseudo-locale marks it)", async () => {
    await setLanguage("en-XA");
    for (const [mode, name] of Object.entries(ENGLISH)) {
      expect(actionDisplayName(action({ mode, name, isBuiltIn: true }), t)).toBe(pseudoize(name));
    }
  });

  it("shows a renamed built-in as typed, in every language", async () => {
    const renamed = action({ mode: "WhatToSay", name: "My words", isBuiltIn: true });
    expect(actionDisplayName(renamed, t)).toBe("My words");
    await setLanguage("en-XA");
    expect(actionDisplayName(renamed, t)).toBe("My words");
  });

  it("shows a custom action as typed, even when it is named like a built-in", async () => {
    await setLanguage("en-XA");
    expect(actionDisplayName(action({ mode: "Custom1", name: "Say", isBuiltIn: false }), t)).toBe("Say");
    expect(actionDisplayName(action({ mode: "WhatToSay", name: "Say", isBuiltIn: false }), t)).toBe("Say");
  });

  it("does not take another built-in's English default for this one's default", async () => {
    await setLanguage("en-XA");
    // "Say" typed into the Assist action is the user's own text, not Assist's default
    expect(actionDisplayName(action({ mode: "Assist", name: "Say", isBuiltIn: true }), t)).toBe("Say");
  });
});

describe("modeDisplayName and actionNameForMode", () => {
  it("names a mode in English as getModeLabel always did, and in the pseudo-locale from the catalog", async () => {
    const english = { MeetingSummary: "Summary", ActionItemsExtraction: "Actions", BookmarkSuggestions: "Bookmarks", MeetingAsk: "Ask meeting", ...ENGLISH };
    for (const [mode, name] of Object.entries(english)) expect(modeDisplayName(mode, t)).toBe(name);
    await setLanguage("en-XA");
    for (const [mode, name] of Object.entries(english)) expect(modeDisplayName(mode, t)).toBe(pseudoize(name));
  });

  it("uses the saved action: a rename as typed, an unchanged built-in translated, an unknown mode by its mode", async () => {
    const actions = {
      Assist: action({ mode: "Assist", name: "Assist", isBuiltIn: true }),
      WhatToSay: action({ mode: "WhatToSay", name: "My words", isBuiltIn: true }),
      Mine: action({ mode: "Mine", name: "Mine" }),
    };
    await setLanguage("en-XA");
    expect(actionNameForMode(actions, "Assist", t)).toBe(pseudoize("Assist"));
    expect(actionNameForMode(actions, "WhatToSay", t)).toBe("My words");
    expect(actionNameForMode(actions, "Mine", t)).toBe("Mine");
    expect(actionNameForMode(actions, "Recap", t)).toBe(pseudoize("Recap"));
    expect(actionNameForMode(actions, "Gone", t)).toBe("Gone");
  });
});

// Saved by v3.1.0 and v3.3.0 (the same shape): the built-ins carry their English names, plus a custom action.
const savedConfig = (): AllActionConfigs => ({
  globalDefaults: {
    transcriptWindowSeconds: 300, temperature: 0.3, questionDetection: true, autoTrigger: false,
    ignoreCallChecks: true, ignoredQuestionPhrases: "",
  },
  customInstructions: "",
  instructionPresets: { tone: null, format: null, length: null, opinion: null },
  actions: {
    ...Object.fromEntries(Object.entries(ENGLISH).map(([mode, name]) => [mode, action({ mode, name, isBuiltIn: true })])),
    Mine: action({ mode: "Mine", name: "Say", isBuiltIn: false }),
  },
});

describe.each(["v3.1.0", "v3.3.0"])("a config saved by %s", (version) => {
  beforeEach(() => {
    disk.writes = [];
    const saved = savedConfig();
    // a built-in a user renamed (v3.3.0 saved configs carry such edits)
    if (version === "v3.3.0") saved.actions.Recap = action({ mode: "Recap", name: "Wrap up", isBuiltIn: true });
    disk.saved = saved;
  });

  it("keeps every saved name, writes nothing on load, and shows built-ins translated and typed names as typed", async () => {
    const before = structuredClone(disk.saved) as AllActionConfigs;
    await useAIActionsStore.getState().loadConfigs();
    const { actions } = useAIActionsStore.getState().configs;
    for (const [id, saved] of Object.entries(before.actions)) expect(actions[id].name).toBe(saved.name);
    expect(disk.writes).toEqual([]);

    await setLanguage("en-XA");
    expect(actionDisplayName(actions.Assist, t)).toBe(pseudoize("Assist"));
    expect(actionDisplayName(actions.AskQuestion, t)).toBe(pseudoize("Ask"));
    expect(actionDisplayName(actions.Recap, t)).toBe(version === "v3.3.0" ? "Wrap up" : pseudoize("Recap"));
    // a custom action that is named like a built-in stays as typed
    expect(actionDisplayName(actions.Mine, t)).toBe("Say");
    // what is saved is still English
    expect(useAIActionsStore.getState().configs.actions.WhatToSay.name).toBe("Say");
  });
});
