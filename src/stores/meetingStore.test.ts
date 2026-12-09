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
import { EMPTY_CANDIDATE_PROFILE, EMPTY_CANDIDATE_PROFILES } from "../lib/candidateProfile";
import { useMeetingStore } from "./meetingStore";
import { useScenarioStore } from "./scenarioStore";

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

beforeAll(() => {
  mockWindows("launcher");
  mockIPC((cmd, args) => {
    calls.set(cmd, args as Record<string, unknown>);
    if (cmd === "stop_capture" && stopError) throw stopError;
    return cmd === "start_meeting" ? JSON.stringify({ id: "meeting-1", title: "Standup" }) : [];
  });
});

beforeEach(() => {
  calls.clear();
  saved.config = {};
  stopError = undefined;
});

it("keeps the meeting open if the MAI transcript is still draining", async () => {
  const meetings = useMeetingStore.getState();
  await meetings.startMeetingFlow("Standup", "online", "team_meeting");
  stopError = { code: "stt.maiDrainTimeout", params: {}, message: "Azure MAI Streaming took too long to finish the last words." };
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

  it.each(["interview", "team_meeting"] as const)("scopes the profile to Interview when starting %s", async (scenario) => {
    saved.config.candidateProfileState = {
      ...EMPTY_CANDIDATE_PROFILES,
      profile: { ...EMPTY_CANDIDATE_PROFILE, role: "Synthetic role" },
      interviewStage: "coding",
    };
    await useMeetingStore.getState().startMeetingFlow("Synthetic meeting", "online", scenario);
    const start = calls.get("start_meeting");
    expect(start).toBeDefined();
    if (scenario === "interview") {
      expect(start?.candidateContext).toContain("Target role: Synthetic role");
      expect(start?.candidateContext).toContain("in the language requested");
    } else {
      expect(start).not.toHaveProperty("candidateContext");
    }
    expect(calls.get("set_active_scenario")?.systemPrompt).not.toContain("Synthetic role");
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

describe("an in-person meeting's room microphone", () => {
  const you = { role: "You", device_id: "usb-mic", is_input_device: true, stt_provider: "deepgram" } as const;
  const them = { role: "Them", device_id: "speakers", is_input_device: false, stt_provider: "deepgram" } as const;
  let savedAudio: unknown;

  beforeEach(async () => {
    const { useConfigStore } = await import("./configStore");
    savedAudio = useConfigStore.getState().meetingAudioConfig;
    useConfigStore.setState({
      meetingAudioConfig: { you: { ...you }, them: { ...them }, recording_enabled: false, preset_name: null },
    });
  });

  afterEach(async () => {
    const { useConfigStore } = await import("./configStore");
    useConfigStore.setState({ meetingAudioConfig: savedAudio as never });
    useMeetingStore.setState({ roomMic: null, audioMode: "online" });
  });

  const capturedThem = () => JSON.parse(calls.get("start_capture_per_party")?.themConfig as string);

  it("records the room with the microphone picked in the setup dialog, not with what Them hears online", async () => {
    await useMeetingStore.getState().startMeetingFlow("Workshop", "in_person", "team_meeting", { roomMic: "room-mic" });
    expect(capturedThem()).toMatchObject({ device_id: "room-mic", is_input_device: true, stt_provider: "deepgram" });
    expect(useMeetingStore.getState().roomMic).toBe("room-mic");
    const { useConfigStore } = await import("./configStore");
    // The saved setup still hears this PC, for the next online call.
    expect(useConfigStore.getState().meetingAudioConfig?.them).toMatchObject({ device_id: "speakers", is_input_device: false });
  });

  it("uses the You microphone when none was picked (the shortcut, the tray)", async () => {
    await useMeetingStore.getState().startMeetingFlow("Workshop", "in_person", "team_meeting");
    expect(capturedThem()).toMatchObject({ device_id: "usb-mic", is_input_device: true });
  });

  it("leaves an online meeting's Them on this PC's sound", async () => {
    await useMeetingStore.getState().startMeetingFlow("Standup", "online", "team_meeting", { roomMic: "room-mic" });
    expect(capturedThem()).toMatchObject({ device_id: "speakers", is_input_device: false });
    expect(useMeetingStore.getState().roomMic).toBeNull();
  });
});
