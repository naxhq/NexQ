import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** config.json, and what the plugin tells each window when another one saves to it. */
const disk = vi.hoisted(() => ({
  saved: {} as Record<string, unknown>,
  writes: [] as string[],
  changeHandlers: {} as Record<string, (value: unknown) => void>,
  stopped: 0,
}));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => disk.saved[key],
    set: async (key: string, value: unknown) => {
      disk.saved[key] = value;
      disk.writes.push(key);
    },
    onKeyChange: async (key: string, handler: (value: unknown) => void) => {
      disk.changeHandlers[key] = handler;
      return () => {
        disk.stopped += 1;
      };
    },
  }),
}));

import { isScenarioModified, scenarioLabel, useScenarioStore, watchSavedScenarios } from "./scenarioStore";
import type { ScenarioTemplate } from "../lib/types";

const custom = (id: string, name: string, system_prompt = "Prompt") =>
  ({ id, name, system_prompt, is_custom: true }) as ScenarioTemplate;
const boardReview = custom("custom_1", "Board review");

beforeEach(() => {
  disk.saved = {};
  disk.writes = [];
  disk.changeHandlers = {};
  disk.stopped = 0;
});

afterEach(() => {
  useScenarioStore.setState({ activeScenarioId: "team_meeting", customScenarios: [], scenarioOverrides: {} });
});

describe("resolveScenario", () => {
  const resolve = useScenarioStore.getState().resolveScenario;

  it("keeps a built-in scenario, and a custom one that exists", () => {
    useScenarioStore.setState({ customScenarios: [boardReview] });
    expect(resolve("interview")).toBe("interview");
    expect(resolve("custom_1")).toBe("custom_1");
  });

  it("falls back to Team Meeting for a custom scenario that was deleted", () => {
    expect(resolve("custom_1")).toBe("team_meeting");
  });
});

describe("scenarioLabel", () => {
  it("reads a built-in scenario's id as words", () => {
    expect(scenarioLabel("team_meeting", [])).toBe("team meeting");
  });

  it("uses a custom scenario's name, also once it was deleted", () => {
    expect(scenarioLabel("custom_1", [boardReview])).toBe("Board review");
    expect(scenarioLabel("custom_1", [])).toBe("custom scenario");
  });
});

describe("watchSavedScenarios", () => {
  it("shows prompts another window saved, and a later edit here keeps them", async () => {
    await watchSavedScenarios();
    disk.changeHandlers.scenarioOverrides({ interview: { system_prompt: "From the overlay" } });

    const scenarios = useScenarioStore.getState();
    expect(scenarios.scenarioOverrides.interview?.system_prompt).toBe("From the overlay");

    scenarios.updatePrompt("lecture", "system_prompt", "From the launcher");
    await vi.waitFor(() => {
      expect(disk.saved.scenarioOverrides).toEqual({
        interview: { system_prompt: "From the overlay" },
        lecture: { system_prompt: "From the launcher" },
      });
    });
  });

  it("shows custom scenarios another window saved, and a later one here keeps them", async () => {
    await watchSavedScenarios();
    disk.changeHandlers.customScenarios([boardReview]);

    const scenarios = useScenarioStore.getState();
    expect(scenarios.resolveScenario("custom_1")).toBe("custom_1");

    scenarios.createCustomScenario(custom("custom_2", "Client call"));
    await vi.waitFor(() => {
      expect((disk.saved.customScenarios as ScenarioTemplate[]).map((s) => s.id)).toEqual(["custom_1", "custom_2"]);
    });
  });

  it("empties a list another window removed", async () => {
    useScenarioStore.setState({ customScenarios: [boardReview] });
    await watchSavedScenarios();
    disk.changeHandlers.customScenarios(undefined);
    expect(useScenarioStore.getState().customScenarios).toEqual([]);
  });

  it("follows the saved pick in every window (a pick made in the meeting window's Settings reaches the launcher)", async () => {
    await watchSavedScenarios();
    disk.changeHandlers.defaultScenarioId("lecture");
    expect(useScenarioStore.getState().activeScenarioId).toBe("lecture");
    // a pick that was removed is Team Meeting again
    disk.changeHandlers.defaultScenarioId(undefined);
    expect(useScenarioStore.getState().activeScenarioId).toBe("team_meeting");
  });

  it("never watches the old key (v3.9.5 and older kept the last meeting's scenario there)", async () => {
    await watchSavedScenarios();
    expect(disk.changeHandlers.activeScenarioId).toBeUndefined();
  });

  it("stops watching when asked", async () => {
    const stop = await watchSavedScenarios();
    stop();
    expect(disk.stopped).toBe(Object.keys(disk.changeHandlers).length);
  });
});

describe("the saved pick (Active Scenario of Settings)", () => {
  it("is read from defaultScenarioId", async () => {
    disk.saved.defaultScenarioId = "lecture";
    await useScenarioStore.getState().loadScenarioConfig();
    expect(useScenarioStore.getState().activeScenarioId).toBe("lecture");
  });

  it("is Team Meeting for a config that has only the old key: every start of v3.9.5 wrote its scenario there", async () => {
    disk.saved.activeScenarioId = "interview";
    await useScenarioStore.getState().loadScenarioConfig();
    expect(useScenarioStore.getState().activeScenarioId).toBe("team_meeting");
    // and the old key stays as it was
    useScenarioStore.getState().setActiveScenario("lecture");
    await vi.waitFor(() => expect(disk.saved.defaultScenarioId).toBe("lecture"));
    expect(disk.saved.activeScenarioId).toBe("interview");
    expect(disk.writes).not.toContain("activeScenarioId");
  });

  it("is saved under the new key when a deleted custom scenario falls back to Team Meeting", async () => {
    useScenarioStore.setState({ activeScenarioId: "custom_1", customScenarios: [boardReview] });
    useScenarioStore.getState().deleteCustomScenario("custom_1");
    await vi.waitFor(() => expect(disk.saved.defaultScenarioId).toBe("team_meeting"));
    expect(disk.writes).not.toContain("activeScenarioId");
  });
});

describe("updateCustomScenario", () => {
  it("replaces the scenario in place with one save, so no window sees it missing", async () => {
    useScenarioStore.setState({
      activeScenarioId: "custom_1",
      customScenarios: [boardReview, custom("custom_2", "Client call")],
    });
    useScenarioStore.getState().updateCustomScenario(custom("custom_1", "Board review", "Edited"));

    const { customScenarios, activeScenarioId } = useScenarioStore.getState();
    expect(customScenarios.map((s) => s.system_prompt)).toEqual(["Edited", "Prompt"]);
    expect(activeScenarioId).toBe("custom_1");
    await vi.waitFor(() => expect(disk.writes).toEqual(["customScenarios"]));
    expect(disk.saved.customScenarios).toEqual(customScenarios);
  });
});

describe("resetScenarioPrompt", () => {
  it("removes that one prompt's override, keeps the other, and saves", async () => {
    useScenarioStore.setState({
      scenarioOverrides: { lecture: { system_prompt: "Mine", summary_prompt: "Mine too" }, interview: { summary_prompt: "Other" } },
    });
    useScenarioStore.getState().resetScenarioPrompt("lecture", "summary_prompt");
    const { scenarioOverrides } = useScenarioStore.getState();
    expect(scenarioOverrides.lecture).toEqual({ system_prompt: "Mine" });
    expect(scenarioOverrides.interview).toEqual({ summary_prompt: "Other" });
    await vi.waitFor(() => expect(disk.saved.scenarioOverrides).toEqual(scenarioOverrides));
  });

  it("deletes the scenario's entry when no prompt override is left", async () => {
    useScenarioStore.setState({ scenarioOverrides: { lecture: { summary_prompt: "Mine" } } });
    useScenarioStore.getState().resetScenarioPrompt("lecture", "summary_prompt");
    expect(useScenarioStore.getState().scenarioOverrides).toEqual({});
    // a leftover field of an older version is not an override
    useScenarioStore.setState({ scenarioOverrides: { lecture: { summary_prompt: "Mine", question_detection_prompt: "old" } as never } });
    useScenarioStore.getState().resetScenarioPrompt("lecture", "summary_prompt");
    expect(useScenarioStore.getState().scenarioOverrides).toEqual({});
    await vi.waitFor(() => expect(disk.saved.scenarioOverrides).toEqual({}));
  });

  it("does nothing for a prompt that was not overridden", () => {
    useScenarioStore.setState({ scenarioOverrides: { lecture: { system_prompt: "Mine" } } });
    useScenarioStore.getState().resetScenarioPrompt("lecture", "summary_prompt");
    useScenarioStore.getState().resetScenarioPrompt("webinar", "summary_prompt");
    expect(useScenarioStore.getState().scenarioOverrides).toEqual({ lecture: { system_prompt: "Mine" } });
  });
});

describe("a config saved before the Question Detection prompt was removed", () => {
  it("loads, and its leftover field is no edit of the scenario", async () => {
    disk.saved = {
      customScenarios: [{ ...boardReview, summary_prompt: "S", question_detection_prompt: "Q" }],
      scenarioOverrides: { lecture: { question_detection_prompt: "Mine" }, interview: { question_detection_prompt: "Mine", summary_prompt: "Edited" } },
    };
    await useScenarioStore.getState().loadScenarioConfig();
    const { customScenarios, scenarioOverrides } = useScenarioStore.getState();
    expect(customScenarios).toHaveLength(1);
    expect(isScenarioModified(scenarioOverrides.lecture)).toBe(false);
    expect(isScenarioModified(scenarioOverrides.interview)).toBe(true);
    expect(isScenarioModified(scenarioOverrides.webinar)).toBe(false);
    expect(isScenarioModified({ system_prompt: "x" })).toBe(true);
    expect(isScenarioModified({})).toBe(false);
  });
});
