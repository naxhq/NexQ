import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** config.json: what is saved, and every key written to it. */
const disk = vi.hoisted(() => ({ saved: {} as Record<string, unknown>, writes: [] as string[] }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => disk.saved[key],
    set: async (key: string, value: unknown) => {
      disk.saved[key] = value;
      disk.writes.push(key);
    },
  }),
}));

import { useMeetingStore } from "./meetingStore";
import { useScenarioStore } from "./scenarioStore";
import { useConfigStore } from "./configStore";
import { getScenarioById } from "../lib/scenarios";
import { mockBackend, seedWorkspaces, ws } from "../workspace/testUtils";

function backend() {
  return mockBackend({
    start_meeting: () => JSON.stringify({ id: "m-1", title: "Standup", workspace_id: "general" }),
  });
}

/** The scenario the meeting was saved with, and the system prompt pushed for the live answers. */
const startedWith = (b: ReturnType<typeof backend>) => ({
  scenario: b.called("update_meeting_mode")[0]?.args.aiScenario,
  prompt: b.called("set_active_scenario")[0]?.args.systemPrompt,
});

beforeEach(() => {
  disk.saved = {};
  disk.writes = [];
  seedWorkspaces([ws({ id: "general", name: "General", is_default: true, default_scenario: null })], "general");
  useConfigStore.setState({ rememberedMeetingSetup: null });
});
afterEach(() => {
  useMeetingStore.getState().stopTimer();
  useMeetingStore.setState({ activeMeeting: null, currentView: "launcher", isRecording: false, aiScenario: "team_meeting" });
  useScenarioStore.setState({ activeScenarioId: "team_meeting", customScenarios: [], scenarioOverrides: {} });
});

describe("a meeting started without a pick uses the Active Scenario of Settings", () => {
  it("is a lecture when Lecture is picked in Settings", async () => {
    useScenarioStore.setState({ activeScenarioId: "lecture" });
    const b = backend();
    await useMeetingStore.getState().startMeetingFlow("Standup", "online");
    expect(startedWith(b)).toEqual({ scenario: "lecture", prompt: getScenarioById("lecture")!.system_prompt });
    expect(useMeetingStore.getState().aiScenario).toBe("lecture");
  });

  it("reads the pick Settings saved, though this window has not loaded it yet", async () => {
    disk.saved.activeScenarioId = "webinar";
    const b = backend();
    await useMeetingStore.getState().startMeetingFlow("Standup", "online");
    expect(startedWith(b).scenario).toBe("webinar");
  });

  it("is Team Meeting when nothing is picked, and when the picked custom scenario was deleted", async () => {
    let b = backend();
    await useMeetingStore.getState().startMeetingFlow("Standup", "online");
    expect(startedWith(b).scenario).toBe("team_meeting");
    useMeetingStore.setState({ activeMeeting: null });
    useScenarioStore.setState({ activeScenarioId: "custom_9" });
    b = backend();
    await useMeetingStore.getState().startMeetingFlow("Standup", "online");
    expect(startedWith(b).scenario).toBe("team_meeting");
  });

  it("comes after the workspace's own scenario and the start window's remembered one", async () => {
    useScenarioStore.setState({ activeScenarioId: "lecture" });
    useConfigStore.setState({ rememberedMeetingSetup: { audioMode: "online", scenario: "webinar" } });
    let b = backend();
    await useMeetingStore.getState().startMeetingFlow("Standup", "online");
    expect(startedWith(b).scenario).toBe("webinar");
    useMeetingStore.setState({ activeMeeting: null });
    seedWorkspaces([ws({ id: "general", name: "General", is_default: true, default_scenario: "interview" })], "general");
    b = backend();
    await useMeetingStore.getState().startMeetingFlow("Standup", "online");
    expect(startedWith(b).scenario).toBe("interview");
  });
});

describe("starting a meeting never changes the Active Scenario of Settings", () => {
  it("leaves the pick on Lecture after an explicit Interview start, and across a reload", async () => {
    disk.saved.activeScenarioId = "lecture";
    useScenarioStore.setState({ activeScenarioId: "lecture" });
    const b = backend();
    await useMeetingStore.getState().startMeetingFlow("Standup", "online", "interview");
    expect(startedWith(b)).toEqual({ scenario: "interview", prompt: getScenarioById("interview")!.system_prompt });
    expect(useScenarioStore.getState().activeScenarioId).toBe("lecture");
    expect(disk.writes).not.toContain("activeScenarioId");
    expect(disk.saved.activeScenarioId).toBe("lecture");
    // a reload reads the saved pick
    useScenarioStore.setState({ activeScenarioId: "team_meeting" });
    await useScenarioStore.getState().loadScenarioConfig();
    expect(useScenarioStore.getState().activeScenarioId).toBe("lecture");
  });

  it("does the same for a workspace's scenario", async () => {
    seedWorkspaces([ws({ id: "general", name: "General", is_default: true, default_scenario: "interview" })], "general");
    useScenarioStore.setState({ activeScenarioId: "lecture" });
    const b = backend();
    await useMeetingStore.getState().startMeetingFlow("Standup", "online");
    expect(startedWith(b).scenario).toBe("interview");
    expect(useScenarioStore.getState().activeScenarioId).toBe("lecture");
    expect(disk.writes).not.toContain("activeScenarioId");
  });
});
