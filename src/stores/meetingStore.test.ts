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
import { endedMeetingState, useMeetingStore } from "./meetingStore";
import { useScenarioStore } from "./scenarioStore";
import { useConfigStore } from "./configStore";

const boardReview = {
  id: "custom_1",
  name: "Board review",
  description: "Custom scenario",
  system_prompt: "Board system prompt",
  summary_prompt: "Board summary prompt",
  is_custom: true,
};

const calls = new Map<string, Record<string, unknown>>();
let stopError: unknown;
/** The id the next start_meeting answers with, and a stop_capture held back until released. */
let nextMeetingId = "meeting-1";
let heldStop: Promise<unknown> | null = null;
/** What `check_meeting_ai` does: never answers by default, so a start that waited for it would hang. */
let aiCheck: () => Promise<unknown> = () => new Promise(() => {});

beforeAll(() => {
  mockWindows("launcher");
  mockIPC((cmd, args) => {
    calls.set(cmd, args as Record<string, unknown>);
    if (cmd === "stop_capture" && stopError) throw stopError;
    if (cmd === "stop_capture" && heldStop) return heldStop;
    if (cmd === "check_meeting_ai") return aiCheck();
    return cmd === "start_meeting" ? JSON.stringify({ id: nextMeetingId, title: "Standup" }) : [];
  });
});

beforeEach(() => {
  calls.clear();
  saved.config = {};
  stopError = undefined;
  nextMeetingId = "meeting-1";
  heldStop = null;
  aiCheck = () => new Promise(() => {});
  useConfigStore.setState({ llmProvider: "ollama", llmModel: "" });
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

describe("the background AI check of a starting meeting", () => {
  it("does not wait for the check: the meeting is running while it is still pending", async () => {
    useConfigStore.setState({ llmProvider: "ollama", llmModel: "qwen3:0.6b" });
    await useMeetingStore.getState().startMeetingFlow("Standup", "online", "team_meeting");
    await vi.waitFor(() => expect(calls.has("check_meeting_ai")).toBe(true));
    expect(useMeetingStore.getState().activeMeeting?.id).toBe("meeting-1");
    expect(useMeetingStore.getState().meetingStarting).toBe(false);
    // The check starts after the meeting does, never before.
    expect([...calls.keys()].indexOf("start_meeting")).toBeLessThan([...calls.keys()].indexOf("check_meeting_ai"));
  });

  it("is not made when no AI is set up", async () => {
    await useMeetingStore.getState().startMeetingFlow("Standup", "online", "team_meeting");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.has("check_meeting_ai")).toBe(false);
  });

  it("never stops the meeting from starting when the check fails", async () => {
    useConfigStore.setState({ llmProvider: "ollama", llmModel: "qwen3:0.6b" });
    aiCheck = async () => { throw new Error("provider unreachable"); };
    await useMeetingStore.getState().startMeetingFlow("Standup", "online", "team_meeting");
    await vi.waitFor(() => expect(calls.has("check_meeting_ai")).toBe(true));
    expect(useMeetingStore.getState().activeMeeting?.id).toBe("meeting-1");
  });
});

describe("a meeting started while the one before is still being saved", () => {
  it("stays: the end of the first one resets only its own meeting", async () => {
    nextMeetingId = "A";
    await useMeetingStore.getState().startMeetingFlow("First", "online", "team_meeting");
    let release!: () => void;
    heldStop = new Promise<void>((resolve) => { release = resolve; });
    const ending = useMeetingStore.getState().endMeetingFlow();
    nextMeetingId = "B";
    await useMeetingStore.getState().startMeetingFlow("Second", "in_person", "interview");
    expect(useMeetingStore.getState().activeMeeting?.id).toBe("B");
    release();
    await ending;
    const s = useMeetingStore.getState();
    expect(s.activeMeeting?.id).toBe("B");
    expect(s.isRecording).toBe(true);
    expect(s.audioMode).toBe("in_person");
    expect(s.aiScenario).toBe("interview");
    expect(s.currentView).toBe("overlay");
    useMeetingStore.getState().stopTimer();
  });

  it("an end with nothing started after it still resets everything", async () => {
    nextMeetingId = "A";
    await useMeetingStore.getState().startMeetingFlow("First", "in_person", "interview");
    await useMeetingStore.getState().endMeetingFlow();
    expect(useMeetingStore.getState()).toMatchObject({ activeMeeting: null, audioMode: "online", aiScenario: "team_meeting", currentView: "launcher" });
  });
});

describe("the mode of a start after a meeting ended", () => {
  it("is online for a quick start, and an explicit choice still counts", async () => {
    useMeetingStore.setState({ ...endedMeetingState(), audioMode: "in_person", roomMic: "room-mic" });
    useMeetingStore.setState({ ...endedMeetingState() });
    await useMeetingStore.getState().startMeetingFlow("Standup");
    expect(useMeetingStore.getState().audioMode).toBe("online");
    expect(calls.get("update_meeting_mode")).toMatchObject({ audioMode: "online" });
    useMeetingStore.setState({ ...endedMeetingState() });
    await useMeetingStore.getState().startMeetingFlow("Standup", "in_person");
    expect(calls.get("update_meeting_mode")).toMatchObject({ audioMode: "in_person" });
  });

  it("is what the normal end leaves, field for field", async () => {
    await useMeetingStore.getState().startMeetingFlow("Standup", "in_person", "interview");
    await useMeetingStore.getState().endMeetingFlow();
    const after = useMeetingStore.getState();
    for (const [key, value] of Object.entries(endedMeetingState())) {
      expect(after[key as keyof typeof after], key).toEqual(value);
    }
  });
});

describe("startMeetingFlow's scenario", () => {
  it("uses a custom scenario's prompts, even one saved by another window", async () => {
    saved.config.customScenarios = [boardReview];
    await useMeetingStore.getState().startMeetingFlow("Standup", "online", "custom_1");

    expect(calls.get("set_active_scenario")).toEqual({
      systemPrompt: "Board system prompt",
      standardTeamMeeting: false,
    });
    expect(calls.get("update_meeting_mode")).toMatchObject({ aiScenario: "custom_1" });
    await vi.waitFor(() => {
      expect(calls.get("plugin:event|emit")).toMatchObject({ payload: { aiScenario: "custom_1" } });
    });
  });

  it("keeps the scenario's name for both windows: in the store and in the start payload", async () => {
    saved.config.customScenarios = [boardReview];
    await useMeetingStore.getState().startMeetingFlow("Standup", "online", "custom_1");
    expect(useMeetingStore.getState().aiScenarioName).toBe("Board review");
    await vi.waitFor(() => {
      expect(calls.get("plugin:event|emit")).toMatchObject({ payload: { aiScenario: "custom_1", aiScenarioName: "Board review" } });
    });
  });

  it("runs as Team Meeting when its custom scenario was deleted", async () => {
    await useMeetingStore.getState().startMeetingFlow("Standup", "online", "custom_1");

    expect(calls.get("set_active_scenario")).toMatchObject({ systemPrompt: BUILT_IN_SCENARIOS[0].system_prompt, standardTeamMeeting: true });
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
