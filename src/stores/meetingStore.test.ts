import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** config.json, which other windows may have written since this one read it. */
const saved = vi.hoisted(() => ({ config: {} as Record<string, unknown> }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.config[key],
    set: async () => {},
  }),
}));

import { BUILT_IN_SCENARIOS } from "../lib/scenarios";
import { useMeetingStore } from "./meetingStore";
import { useScenarioStore } from "./scenarioStore";
import { useConfigStore } from "./configStore";

const boardReview = {
  id: "custom_1",
  name: "Board review",
  description: "Custom scenario",
  system_prompt: "Board system prompt",
  summary_prompt: "Board summary prompt",
  question_detection_prompt: "Board question prompt",
  is_custom: true,
};

const calls = new Map<string, Record<string, unknown>>();
let stopError: unknown;
let checkError: unknown;
let reserveError: unknown;
let outputOk = true;
const reserve = { provider: "custom", model: "nexq-smoke", base_url: "http://127.0.0.1:4219/v1" } as const;

beforeAll(() => {
  mockWindows("launcher");
  mockIPC((cmd, args) => {
    calls.set(cmd, args as Record<string, unknown>);
    if (cmd === "stop_capture" && stopError) throw stopError;
    if (cmd === "check_meeting_ai" && checkError) throw checkError;
    if (cmd === "start_meeting" && reserveError && (args as Record<string, unknown> | undefined)?.aiReserve) throw reserveError;
    if (cmd === "test_audio_device") return (args as Record<string, unknown> | undefined)?.isInput === true || outputOk;
    if (cmd === "test_stt_connection") return true;
    return cmd === "start_meeting" ? JSON.stringify({ id: "meeting-1", title: "Standup" }) : [];
  });
});

beforeEach(() => {
  calls.clear();
  saved.config = {};
  stopError = undefined;
  checkError = undefined;
  reserveError = undefined;
  outputOk = true;
  useConfigStore.setState({ requireAiBeforeMeeting: false, meetingAiReserve: null, meetingAudioConfig: null, micDeviceId: null, systemDeviceId: null });
});

it.each(["stt.maiDrainTimeout", "stt.whisperDrainTimeout"])("keeps the meeting open on %s", async (code) => {
  const meetings = useMeetingStore.getState();
  await meetings.startMeetingFlow("Standup", "online", "team_meeting");
  stopError = { code, params: {}, message: "The transcript is still draining." };
  await expect(meetings.endMeetingFlow()).rejects.toThrow("Press End again");
  expect(useMeetingStore.getState().activeMeeting?.id).toBe("meeting-1");
  expect(calls.has("end_meeting")).toBe(false);
});

afterEach(() => {
  const meetings = useMeetingStore.getState();
  meetings.stopTimer();
  useMeetingStore.setState({ activeMeeting: null, currentView: "launcher", isRecording: false, aiScenario: "team_meeting" });
  useScenarioStore.setState({ activeScenarioId: "team_meeting", customScenarios: [], scenarioOverrides: {} });
});

describe("startMeetingFlow's scenario", () => {
  it("does not accept a working default input as proof of a working output", async () => {
    useConfigStore.setState({ requireAiBeforeMeeting: true });
    outputOk = false;
    await expect(useMeetingStore.getState().startMeetingFlow()).rejects.toThrow("output");
    expect(calls.get("test_audio_device")).toEqual({ deviceId: "default", isInput: false });
    expect(calls.has("check_meeting_ai")).toBe(false);
    expect(calls.has("start_meeting")).toBe(false);
  });
  it("checks required AI before creating a meeting and allows retry", async () => {
    useConfigStore.setState({ requireAiBeforeMeeting: true });
    checkError = new Error("model unreachable");
    const meetings = useMeetingStore.getState();
    await expect(meetings.startMeetingFlow()).rejects.toThrow("model unreachable");
    expect(calls.has("start_meeting")).toBe(false);
    checkError = undefined;
    calls.clear();
    await Promise.all([meetings.startMeetingFlow(), meetings.startMeetingFlow()]);
    expect([...calls.keys()].indexOf("check_meeting_ai")).toBeLessThan([...calls.keys()].indexOf("start_meeting"));
  });

  it("does not test AI when starting with the default preferences", async () => {
    useConfigStore.setState({ meetingAiReserve: reserve });
    await useMeetingStore.getState().startMeetingFlow();
    expect(calls.has("start_meeting")).toBe(true);
    expect(calls.has("check_meeting_ai")).toBe(false);
    expect(calls.get("start_meeting")).not.toHaveProperty("aiReserve");
  });

  it("uses the configured reserve only after the primary start check fails", async () => {
    useConfigStore.setState({ requireAiBeforeMeeting: true, meetingAiReserve: reserve });
    const meetings = useMeetingStore.getState();
    checkError = new Error("primary unreachable");
    await meetings.startMeetingFlow();
    expect(calls.get("start_meeting")).toHaveProperty("aiReserve", reserve);
    meetings.stopTimer();
    useMeetingStore.setState({ activeMeeting: null });
    calls.clear();
    checkError = undefined;
    await meetings.startMeetingFlow();
    expect(calls.get("start_meeting")).not.toHaveProperty("aiReserve");
  });

  it("does not start capture when the backend refuses the reserve", async () => {
    useConfigStore.setState({ requireAiBeforeMeeting: true, meetingAiReserve: reserve });
    checkError = new Error("primary unreachable");
    reserveError = new Error("backup unreachable");
    await expect(useMeetingStore.getState().startMeetingFlow()).rejects.toThrow("backup unreachable");
    expect(useMeetingStore.getState().activeMeeting).toBeNull();
    expect(calls.has("start_capture")).toBe(false);
    expect(calls.has("start_capture_per_party")).toBe(false);
  });
  it.each(["interview", "team_meeting"] as const)("loads legacy profile data and scopes it for %s", async (scenario) => {
    saved.config.candidateProfile = { role: "Backend developer" };
    saved.config.candidateProfiles = [{ id: "p1", name: "Backend", profile: { role: "Backend developer" } }];
    saved.config.activeCandidateProfileId = "p1";
    saved.config.activeInterviewStage = "java_concurrency";
    await useMeetingStore.getState().startMeetingFlow("Demo", "online", scenario);
    const prompt = String(calls.get("set_active_scenario")?.candidateProfile);
    expect(prompt.includes("Target role: Backend developer")).toBe(scenario === "interview");
    expect(prompt.includes("thread safety")).toBe(scenario === "interview");
    expect(useScenarioStore.getState().candidateProfiles).toMatchObject({
      activeId: "p1",
      presets: [{ id: "p1", profile: { role: "Backend developer", resume: "" } }],
    });
  });

  it("uses a custom scenario's prompts, even one saved by another window", async () => {
    saved.config.customScenarios = [boardReview];
    await useMeetingStore.getState().startMeetingFlow("Standup", "online", "custom_1");

    expect(calls.get("set_active_scenario")).toEqual({
      systemPrompt: "Board system prompt",
      summaryPrompt: "Board summary prompt",
      questionDetectionPrompt: "Board question prompt",
    });
    expect(calls.get("update_meeting_mode")).toMatchObject({ aiScenario: "custom_1" });
    await vi.waitFor(() => {
      expect(calls.get("plugin:event|emit")).toMatchObject({ payload: { aiScenario: "custom_1" } });
    });
  });

  it("runs as Team Meeting when its custom scenario was deleted", async () => {
    await useMeetingStore.getState().startMeetingFlow("Standup", "online", "custom_1");

    expect(calls.get("set_active_scenario")).toMatchObject({ systemPrompt: BUILT_IN_SCENARIOS[0].system_prompt });
    expect(calls.get("update_meeting_mode")).toMatchObject({ aiScenario: "team_meeting" });
    expect(useMeetingStore.getState().aiScenario).toBe("team_meeting");
  });
});

it("a new AI title shows on the running meeting and in the recent list, and only there", () => {
  useMeetingStore.setState({
    activeMeeting: { id: "m1", title: "Meeting 2026-11-30 14:05" } as never,
    recentMeetings: [
      { id: "m1", title: "Meeting 2026-11-30 14:05" },
      { id: "m2", title: "Other" },
    ] as never,
  });
  useMeetingStore.getState().applyMeetingTitle("m1", "Budget review");
  expect(useMeetingStore.getState().activeMeeting?.title).toBe("Budget review");
  expect(useMeetingStore.getState().recentMeetings.map((m) => m.title)).toEqual(["Budget review", "Other"]);
  useMeetingStore.getState().applyMeetingTitle("m2", "Hiring sync");
  expect(useMeetingStore.getState().activeMeeting?.title).toBe("Budget review");
  useMeetingStore.setState({ recentMeetings: [] });
});
